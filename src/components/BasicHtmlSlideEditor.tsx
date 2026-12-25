import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  ArrowRight,
  Bold,
  ChevronLeft,
  ChevronRight,
  Code2,
  Columns2,
  Copy,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  ImagePlus,
  Italic,
  LayoutPanelLeft,
  List,
  ListOrdered,
  Minus,
  Palette,
  PenLine,
  Plus,
  Presentation,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Table2,
  Trash2,
  Type,
  Underline,
  Undo2,
  Unlock,
  Upload,
} from 'lucide-react';
import { AppSettings, NoteItem, NoteSlidePage, NoteSlideSize } from '../types/gear';
import {
  escapeHtmlText,
  extractPlainTextFromPages,
  getNoteSlidePages,
  getSlideDimensions,
  resizeImageFileToDataUrl,
  sanitizeSlideHtml,
  SLIDE_HTML_SNIPPETS,
} from '../utils/htmlSlideUtils';
import { getSlideSurfaceStyle, resolveSlideTheme } from '../utils/slideTheme';

type EditorViewMode = 'visual' | 'split' | 'code';
type SlideTransitionStyle = 'slide' | 'fade' | 'none';

const SLIDE_TRANSITION_VARIANTS = {
  slide: {
    enter: (dir: number) => ({
      x: dir >= 0 ? 44 : -44,
      opacity: 0,
    }),
    center: {
      x: 0,
      opacity: 1,
    },
    exit: (dir: number) => ({
      x: dir >= 0 ? -44 : 44,
      opacity: 0,
    }),
  },
  fade: {
    enter: () => ({
      x: 0,
      opacity: 0,
      scale: 0.992,
    }),
    center: {
      x: 0,
      opacity: 1,
      scale: 1,
    },
    exit: () => ({
      x: 0,
      opacity: 0,
      scale: 0.992,
    }),
  },
  none: {
    enter: () => ({ x: 0, opacity: 1 }),
    center: { x: 0, opacity: 1 },
    exit: () => ({ x: 0, opacity: 1 }),
  },
};

interface BasicHtmlSlideEditorProps {
  item: NoteItem;
  settings?: AppSettings;
  isLocked?: boolean;
  onUpdate: (patch: Partial<NoteItem>) => void;
  onOpenImageModal: () => void;
  onExportPpt: () => void;
  onExportPdf: () => void;
  requireUnlock: (action: () => void, desc?: string) => void;
}

const TEXT_COLOR_SWATCHES = [
  { label: '기본 검정', value: '#0f172a' },
  { label: '블루 강조', value: '#2563eb' },
  { label: '레드 경고', value: '#dc2626' },
  { label: '그린 정상', value: '#059669' },
  { label: '앰버 주의', value: '#d97706' },
  { label: '회색 보조', value: '#64748b' },
];

const HIGHLIGHT_SWATCHES = [
  { label: '노랑 형광', value: '#fef08a' },
  { label: '블루 음영', value: '#dbeafe' },
  { label: '그린 음영', value: '#dcfce7' },
  { label: '배경 없음', value: 'transparent' },
];

const FONT_SIZE_PRESETS = [
  { label: '작게', px: '13px' },
  { label: '보통', px: '16px' },
  { label: '크게', px: '20px' },
  { label: '특대', px: '26px' },
];

const IMAGE_WIDTH_PRESETS = ['25%', '40%', '60%', '85%', '100%'];

const DEFAULT_TABLE_HTML = `<table>
  <thead>
    <tr>
      <th>항목</th>
      <th>기준값</th>
      <th>비고</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>내용 1</td>
      <td>0.000</td>
      <td>-</td>
    </tr>
    <tr>
      <td>내용 2</td>
      <td>0.000</td>
      <td>-</td>
    </tr>
  </tbody>
</table><p><br /></p>`;

const DEFAULT_TWO_COL_HTML = `<div style="display:flex; gap:16px; margin:8px 0;">
  <div style="flex:1; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:14px;">
    <h3>좌측 항목 제목</h3>
    <ul>
      <li>핵심 내용을 입력하세요</li>
      <li>세부 설계 기준</li>
    </ul>
  </div>
  <div style="flex:1; background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; padding:14px;">
    <h3>우측 항목 제목</h3>
    <ul>
      <li>비교 또는 개선 내용을 입력하세요</li>
      <li>검증 결과 요약</li>
    </ul>
  </div>
</div><p><br /></p>`;

const DEFAULT_FORMULA_HTML = `<div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:12px 16px; margin:8px 0;">
  <strong>핵심 수식 / 기준</strong><br />
  <code>d = m × z</code> &nbsp;|&nbsp; <code>a = m × (z₁ + z₂) / 2</code>
</div><p><br /></p>`;

const DEFAULT_CALLOUT_HTML = `<div style="background:#fffbeb; border:1px solid #fcd34d; border-radius:8px; padding:12px 16px; margin:8px 0;">
  <strong>CHECK POINT</strong> — 주요 확인 사항이나 주의점을 입력하세요.
</div><p><br /></p>`;

function normalizeEditableHtml(raw: string): string {
  const clean = sanitizeSlideHtml(raw);
  const stripped = clean
    .replace(/<br\s*\/?>/gi, '')
    .replace(/<\/?(?:p|div|span)[^>]*>/gi, '')
    .replace(/&nbsp;/gi, '')
    .trim();
  if (!stripped && !/<(?:img|svg|table|hr)\b/i.test(clean)) {
    return '';
  }
  return clean;
}

/**
 * Compact read-only scaled PPT thumbnail used in the horizontal left-to-right slide filmstrip.
 */
const ReadOnlyPptThumbnail: React.FC<{
  itemTitle: string;
  groupName?: string;
  page: NoteSlidePage;
  pageIndex: number;
  totalPages: number;
  slideSize: NoteSlideSize;
  fallbackImageUrl?: string;
  settings?: AppSettings;
}> = ({
  itemTitle,
  groupName,
  page,
  pageIndex,
  totalPages,
  slideSize,
  fallbackImageUrl,
  settings,
}) => {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.11);
  const dim = getSlideDimensions(slideSize);

  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const updateScale = () => {
      const w = el.clientWidth;
      if (w > 0) setScale(w / dim.canvasW);
    };
    updateScale();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateScale);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, [dim.canvasW]);

  const sanitizedHtml = useMemo(() => sanitizeSlideHtml(page.html), [page.html]);
  const hasInlineImg = /<img\b/i.test(sanitizedHtml);
  const showFallbackImage = pageIndex === 0 && !!fallbackImageUrl && !hasInlineImg;
  const accentColor = settings?.accentColor || '#2563eb';
  const showCi = !!(settings?.showCiInHeader && settings?.ciLogoDataUrl);
  const slideTheme = useMemo(() => resolveSlideTheme(settings), [settings]);
  const surfaceStyle = useMemo(() => getSlideSurfaceStyle(slideTheme), [slideTheme]);

  return (
    <div
      ref={outerRef}
      className="relative w-full overflow-hidden select-none pointer-events-none"
      style={{ aspectRatio: `${dim.canvasW} / ${dim.canvasH}`, backgroundColor: slideTheme.backgroundColor }}
    >
      <div
        className="relative origin-top-left flex flex-col overflow-hidden"
        style={{
          width: `${dim.canvasW}px`,
          height: `${dim.canvasH}px`,
          transform: `scale(${scale})`,
          ...surfaceStyle,
        }}
      >
        {slideTheme.backgroundImageDataUrl && (
          <img
            src={slideTheme.backgroundImageDataUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
            style={{ opacity: slideTheme.backgroundImageOpacity }}
          />
        )}

        {slideTheme.showHeaderBar && (
          <div
            className="relative z-10 shrink-0 px-7 flex items-center justify-between"
            style={{
              height: '52px',
              backgroundColor: slideTheme.headerBgColor,
              color: slideTheme.headerTextColor,
              borderBottom: slideTheme.showAccentBar ? `4px solid ${accentColor}` : 'none',
            }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-[16px] font-extrabold tracking-tight shrink-0">
                A.GEAR
              </span>
              <span className="w-px h-4 opacity-35 bg-current shrink-0" />
              <span className="text-[14px] font-semibold truncate opacity-95">
                {itemTitle || '제목 없음'}
              </span>
              {groupName?.trim() && (
                <span className="text-[11px] font-medium opacity-75 shrink-0">
                  · {groupName.trim()}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {showCi && settings?.ciLogoDataUrl && (
                <img
                  src={settings.ciLogoDataUrl}
                  alt="CI"
                  referrerPolicy="no-referrer"
                  className="h-7 w-auto max-w-[90px] object-contain"
                />
              )}
              <span className="text-[12px] font-mono tabular-nums opacity-80">
                {pageIndex + 1} / {totalPages}
              </span>
            </div>
          </div>
        )}

        {page.title?.trim() && (
          <div className="relative z-10 shrink-0 px-7 pt-4 pb-1">
            <div
              className="text-[20px] font-extrabold tracking-tight border-b pb-1.5"
              style={{
                color: slideTheme.isDarkBackground ? '#f8fafc' : '#0f172a',
                borderColor: slideTheme.isDarkBackground ? 'rgba(148,163,184,0.28)' : '#e2e8f0',
              }}
            >
              {page.title.trim()}
            </div>
          </div>
        )}

        <div className="relative z-10 flex-1 min-h-0 px-7 py-4 overflow-hidden flex gap-5">
          <div className={showFallbackImage ? 'flex-1 min-w-0 overflow-hidden' : 'w-full overflow-hidden'}>
            {sanitizedHtml.trim() ? (
              <div
                className="agear-slide-html"
                style={{ color: slideTheme.isDarkBackground ? '#f1f5f9' : '#0f172a' }}
                dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
              />
            ) : (
              <div className="h-full flex items-center justify-center opacity-40 text-[15px] font-medium">
                빈 슬라이드 ({pageIndex + 1}p)
              </div>
            )}
          </div>
          {showFallbackImage && fallbackImageUrl && (
            <div className="w-[34%] shrink-0 flex items-center justify-center bg-slate-50/90 border border-slate-200 rounded-lg p-3 overflow-hidden">
              <img
                src={fallbackImageUrl}
                alt={itemTitle}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-full object-contain rounded"
              />
            </div>
          )}
        </div>

        {slideTheme.showFooter && (
          <div
            className="relative z-10 shrink-0 px-7 py-2 border-t flex items-center justify-between text-[11px]"
            style={{
              borderColor: slideTheme.isDarkBackground ? 'rgba(148,163,184,0.22)' : '#f1f5f9',
              color: slideTheme.isDarkBackground ? '#94a3b8' : '#94a3b8',
            }}
          >
            <span>{slideTheme.footerText}</span>
            <span className="font-mono tabular-nums">
              {slideSize} · Page {pageIndex + 1} / {totalPages}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

interface InteractiveSlideHandle {
  focusBody: () => void;
  execFormat: (cmd: string, value?: string) => void;
  applyInlineStyle: (prop: 'fontSize' | 'color' | 'backgroundColor', value: string) => void;
  insertHtmlBlock: (html: string) => void;
  insertImageDataUrl: (dataUrl: string, altText?: string) => void;
  tableAction: (action: 'addRow' | 'addCol' | 'delRow' | 'delCol' | 'delTable') => void;
  imageAction: (action: { width?: string; align?: 'left' | 'center' | 'right'; remove?: boolean }) => void;
}

/**
 * Interactive PPT Slide Canvas: users click directly on the slide subtitle or body
 * to edit like PowerPoint/Google Slides, with real-time HTML sanitization & sync.
 */
const InteractivePptSlideCanvas = React.forwardRef<
  InteractiveSlideHandle,
  {
    itemTitle: string;
    groupName?: string;
    page: NoteSlidePage;
    pageIndex: number;
    totalPages: number;
    slideSize: NoteSlideSize;
    fallbackImageUrl?: string;
    settings?: AppSettings;
    isLocked: boolean;
    onRequestUnlock: () => void;
    onChangeTitle: (nextTitle: string) => void;
    onChangeHtml: (nextHtml: string) => void;
    onContextChange: (ctx: { inTable: boolean; hasSelectedImage: boolean }) => void;
  }
>(
  (
    {
      itemTitle,
      groupName,
      page,
      pageIndex,
      totalPages,
      slideSize,
      fallbackImageUrl,
      settings,
      isLocked,
      onRequestUnlock,
      onChangeTitle,
      onChangeHtml,
      onContextChange,
    },
    ref
  ) => {
    const outerRef = useRef<HTMLDivElement | null>(null);
    const editorRef = useRef<HTMLDivElement | null>(null);
    const savedRangeRef = useRef<Range | null>(null);
    const selectedImgRef = useRef<HTMLImageElement | null>(null);
    const lastPageIdRef = useRef<string>('');
    const lastSyncedHtmlRef = useRef<string>('');
    const [scale, setScale] = useState(1);

    const dim = getSlideDimensions(slideSize);
    const accentColor = settings?.accentColor || '#2563eb';
    const showCi = !!(settings?.showCiInHeader && settings?.ciLogoDataUrl);

    useEffect(() => {
      const el = outerRef.current;
      if (!el) return;
      const updateScale = () => {
        const w = el.clientWidth;
        if (w > 0) setScale(w / dim.canvasW);
      };
      updateScale();
      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(updateScale);
        ro.observe(el);
        return () => ro.disconnect();
      }
      window.addEventListener('resize', updateScale);
      return () => window.removeEventListener('resize', updateScale);
    }, [dim.canvasW]);

    const clearImageSelection = useCallback(() => {
      if (selectedImgRef.current) {
        selectedImgRef.current.removeAttribute('data-agear-selected');
        selectedImgRef.current = null;
      }
    }, []);

    const detectContext = useCallback(() => {
      const editor = editorRef.current;
      if (!editor) return;
      let inTable = false;
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        if (editor.contains(range.commonAncestorContainer)) {
          savedRangeRef.current = range.cloneRange();
          let node: Node | null = range.startContainer;
          while (node && node !== editor) {
            if (node instanceof HTMLElement && (node.tagName === 'TD' || node.tagName === 'TH' || node.tagName === 'TABLE')) {
              inTable = true;
              break;
            }
            node = node.parentNode;
          }
        }
      }
      const hasSelectedImage = !!(selectedImgRef.current && editor.contains(selectedImgRef.current));
      if (!hasSelectedImage) {
        selectedImgRef.current = null;
      }
      onContextChange({ inTable, hasSelectedImage });
    }, [onContextChange]);

    // Sync external page switches, unlock transitions, or HTML code edits into contentEditable without breaking caret
    useEffect(() => {
      if (isLocked) {
        lastPageIdRef.current = '';
        return;
      }
      const editor = editorRef.current;
      if (!editor) return;
      const clean = sanitizeSlideHtml(page.html || '');
      if (lastPageIdRef.current !== page.id || clean !== lastSyncedHtmlRef.current) {
        clearImageSelection();
        editor.innerHTML = clean;
        lastPageIdRef.current = page.id;
        lastSyncedHtmlRef.current = clean;
        savedRangeRef.current = null;
        onContextChange({ inTable: false, hasSelectedImage: false });
      }
    }, [isLocked, page.id, page.html, clearImageSelection, onContextChange]);

    const syncFromDom = useCallback(() => {
      const editor = editorRef.current;
      if (!editor) return;
      const clean = normalizeEditableHtml(editor.innerHTML);
      if (clean !== lastSyncedHtmlRef.current) {
        lastSyncedHtmlRef.current = clean;
        onChangeHtml(clean);
      }
    }, [onChangeHtml]);

    const restoreSelectionOrFocus = useCallback(() => {
      const editor = editorRef.current;
      if (!editor) return false;
      editor.focus();
      const sel = window.getSelection();
      if (!sel) return true;
      if (savedRangeRef.current && editor.contains(savedRangeRef.current.commonAncestorContainer)) {
        sel.removeAllRanges();
        sel.addRange(savedRangeRef.current);
      } else if (sel.rangeCount === 0 || !editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        const range = document.createRange();
        range.selectNodeContents(editor);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
        savedRangeRef.current = range.cloneRange();
      }
      return true;
    }, []);

    const getActiveTableCell = useCallback((): HTMLTableCellElement | null => {
      const editor = editorRef.current;
      if (!editor) return null;
      const sel = window.getSelection();
      const range =
        sel && sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).commonAncestorContainer)
          ? sel.getRangeAt(0)
          : savedRangeRef.current;
      if (!range) return null;
      let node: Node | null = range.startContainer;
      while (node && node !== editor) {
        if (node instanceof HTMLTableCellElement) return node;
        node = node.parentNode;
      }
      return null;
    }, []);

    React.useImperativeHandle(
      ref,
      () => ({
        focusBody: () => {
          if (isLocked) {
            onRequestUnlock();
            return;
          }
          restoreSelectionOrFocus();
        },
        execFormat: (cmd: string, value?: string) => {
          if (isLocked) {
            onRequestUnlock();
            return;
          }
          if (!restoreSelectionOrFocus()) return;
          try {
            document.execCommand('styleWithCSS', false, 'true');
          } catch {
            // Ignore browsers that reject styleWithCSS
          }
          document.execCommand(cmd, false, value);
          syncFromDom();
          detectContext();
        },
        applyInlineStyle: (prop, value) => {
          if (isLocked) {
            onRequestUnlock();
            return;
          }
          if (!restoreSelectionOrFocus()) return;
          const editor = editorRef.current;
          const sel = window.getSelection();
          if (!editor || !sel || sel.rangeCount === 0) return;

          if (prop === 'color') {
            try {
              document.execCommand('styleWithCSS', false, 'true');
            } catch {
              // ignore
            }
            document.execCommand('foreColor', false, value);
            syncFromDom();
            return;
          }
          if (prop === 'backgroundColor') {
            try {
              document.execCommand('styleWithCSS', false, 'true');
            } catch {
              // ignore
            }
            document.execCommand('hiliteColor', false, value);
            syncFromDom();
            return;
          }

          // Font size via clean <span style="font-size: ...">
          const range = sel.getRangeAt(0);
          if (!editor.contains(range.commonAncestorContainer)) return;
          if (range.collapsed) {
            const span = document.createElement('span');
            span.style.fontSize = value;
            span.innerHTML = '&#8203;';
            range.insertNode(span);
            const nextRange = document.createRange();
            nextRange.selectNodeContents(span);
            nextRange.collapse(false);
            sel.removeAllRanges();
            sel.addRange(nextRange);
            savedRangeRef.current = nextRange.cloneRange();
          } else {
            const span = document.createElement('span');
            span.style.fontSize = value;
            try {
              const fragment = range.extractContents();
              span.appendChild(fragment);
              range.insertNode(span);
              const nextRange = document.createRange();
              nextRange.selectNodeContents(span);
              sel.removeAllRanges();
              sel.addRange(nextRange);
              savedRangeRef.current = nextRange.cloneRange();
            } catch {
              // Fallback if selection crosses partial table cells
            }
          }
          syncFromDom();
        },
        insertHtmlBlock: (html: string) => {
          if (isLocked) {
            onRequestUnlock();
            return;
          }
          if (!restoreSelectionOrFocus()) return;
          const safe = sanitizeSlideHtml(html);
          document.execCommand('insertHTML', false, safe);
          syncFromDom();
          detectContext();
        },
        insertImageDataUrl: (dataUrl: string, altText?: string) => {
          if (isLocked) {
            onRequestUnlock();
            return;
          }
          if (!restoreSelectionOrFocus()) return;
          const safeAlt = escapeHtmlText(altText || itemTitle || '슬라이드 이미지');
          const snippet = sanitizeSlideHtml(
            `<figure style="text-align:center; margin:10px 0;"><img src="${dataUrl}" alt="${safeAlt}" style="width:60%; max-height:300px; object-fit:contain; margin:0 auto;" /></figure><p><br /></p>`
          );
          document.execCommand('insertHTML', false, snippet);
          syncFromDom();
          detectContext();
        },
        tableAction: (action) => {
          if (isLocked) {
            onRequestUnlock();
            return;
          }
          const cell = getActiveTableCell();
          if (!cell) return;
          const row = cell.parentElement as HTMLTableRowElement | null;
          const table = cell.closest('table');
          if (!row || !table) return;

          const colIndex = cell.cellIndex;

          if (action === 'delTable') {
            table.remove();
            syncFromDom();
            onContextChange({ inTable: false, hasSelectedImage: false });
            return;
          }

          if (action === 'addRow') {
            const targetSection = (row.parentElement?.tagName === 'THEAD'
              ? table.tBodies[0] || table.createTBody()
              : row.parentElement) as HTMLTableSectionElement;
            const colCount = Math.max(1, row.cells.length);
            const newRow = document.createElement('tr');
            for (let i = 0; i < colCount; i += 1) {
              const td = document.createElement('td');
              td.innerHTML = '&nbsp;';
              newRow.appendChild(td);
            }
            if (row.parentElement?.tagName === 'THEAD') {
              targetSection.insertBefore(newRow, targetSection.firstChild);
            } else {
              row.after(newRow);
            }
          } else if (action === 'delRow') {
            const allRows = table.querySelectorAll('tr');
            if (allRows.length <= 1) {
              table.remove();
            } else {
              row.remove();
            }
          } else if (action === 'addCol') {
            const allRows = Array.from(table.querySelectorAll('tr'));
            allRows.forEach((tr) => {
              const isHeader = tr.parentElement?.tagName === 'THEAD' || tr.cells[0]?.tagName === 'TH';
              const newCell = document.createElement(isHeader ? 'th' : 'td');
              newCell.innerHTML = isHeader ? '새 항목' : '&nbsp;';
              const refCell = tr.cells[colIndex];
              if (refCell) refCell.after(newCell);
              else tr.appendChild(newCell);
            });
          } else if (action === 'delCol') {
            const colCount = row.cells.length;
            if (colCount <= 1) {
              table.remove();
            } else {
              const allRows = Array.from(table.querySelectorAll('tr'));
              allRows.forEach((tr) => {
                if (tr.cells[colIndex]) tr.cells[colIndex].remove();
              });
            }
          }

          syncFromDom();
          detectContext();
        },
        imageAction: ({ width, align, remove }) => {
          if (isLocked) {
            onRequestUnlock();
            return;
          }
          const img = selectedImgRef.current;
          if (!img || !editorRef.current?.contains(img)) return;

          if (remove) {
            const parentFig = img.closest('figure');
            if (parentFig && editorRef.current.contains(parentFig)) {
              parentFig.remove();
            } else {
              img.remove();
            }
            selectedImgRef.current = null;
            syncFromDom();
            onContextChange({ inTable: false, hasSelectedImage: false });
            return;
          }

          if (width) {
            img.style.width = width;
            img.style.height = 'auto';
          }
          if (align) {
            const parentFig = img.closest('figure');
            if (parentFig && editorRef.current.contains(parentFig)) {
              parentFig.style.textAlign = align;
            }
            if (align === 'center') {
              img.style.display = 'block';
              img.style.marginLeft = 'auto';
              img.style.marginRight = 'auto';
            } else if (align === 'left') {
              img.style.display = 'block';
              img.style.marginLeft = '0';
              img.style.marginRight = 'auto';
            } else {
              img.style.display = 'block';
              img.style.marginLeft = 'auto';
              img.style.marginRight = '0';
            }
          }
          syncFromDom();
        },
      }),
      [
        isLocked,
        onRequestUnlock,
        restoreSelectionOrFocus,
        syncFromDom,
        detectContext,
        itemTitle,
        getActiveTableCell,
        onContextChange,
      ]
    );

    const handlePaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
      if (isLocked) {
        e.preventDefault();
        onRequestUnlock();
        return;
      }

      const items = Array.from(e.clipboardData.items || []);
      const imageItem = items.find((it) => it.type.startsWith('image/'));
      if (imageItem) {
        e.preventDefault();
        const blob = imageItem.getAsFile();
        if (blob) {
          try {
            const dataUrl = await resizeImageFileToDataUrl(blob);
            const safeAlt = escapeHtmlText(itemTitle || '붙여넣은 이미지');
            const snippet = sanitizeSlideHtml(
              `<figure style="text-align:center; margin:10px 0;"><img src="${dataUrl}" alt="${safeAlt}" style="width:60%; max-height:300px; object-fit:contain; margin:0 auto;" /></figure><p><br /></p>`
            );
            restoreSelectionOrFocus();
            document.execCommand('insertHTML', false, snippet);
            syncFromDom();
          } catch {
            // Ignore unreadable clipboard image
          }
        }
        return;
      }

      const htmlData = e.clipboardData.getData('text/html');
      if (htmlData) {
        e.preventDefault();
        const clean = sanitizeSlideHtml(htmlData);
        document.execCommand('insertHTML', false, clean);
        syncFromDom();
      }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (isLocked) {
        e.preventDefault();
        onRequestUnlock();
        return;
      }
      if (e.key === 'Tab') {
        const cell = getActiveTableCell();
        if (cell) {
          e.preventDefault();
          const table = cell.closest('table');
          if (!table) return;
          const cells = Array.from(table.querySelectorAll('th, td')) as HTMLTableCellElement[];
          const idx = cells.indexOf(cell);
          const nextIdx = e.shiftKey ? idx - 1 : idx + 1;
          if (nextIdx >= 0 && nextIdx < cells.length) {
            const target = cells[nextIdx];
            const r = document.createRange();
            r.selectNodeContents(target);
            r.collapse(false);
            const sel = window.getSelection();
            sel?.removeAllRanges();
            sel?.addRange(r);
            savedRangeRef.current = r.cloneRange();
          } else if (!e.shiftKey && idx === cells.length - 1) {
            // Auto-append a new row on Tab from last cell
            const row = cell.parentElement as HTMLTableRowElement | null;
            const tbody = table.tBodies[0] || table.createTBody();
            const colCount = Math.max(1, row?.cells.length || 1);
            const newRow = document.createElement('tr');
            for (let i = 0; i < colCount; i += 1) {
              const td = document.createElement('td');
              td.innerHTML = '&nbsp;';
              newRow.appendChild(td);
            }
            tbody.appendChild(newRow);
            const firstCell = newRow.cells[0];
            if (firstCell) {
              const r = document.createRange();
              r.selectNodeContents(firstCell);
              r.collapse(true);
              const sel = window.getSelection();
              sel?.removeAllRanges();
              sel?.addRange(r);
              savedRangeRef.current = r.cloneRange();
            }
            syncFromDom();
          }
          return;
        }
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedImgRef.current) {
        e.preventDefault();
        const img = selectedImgRef.current;
        const parentFig = img.closest('figure');
        if (parentFig && editorRef.current?.contains(parentFig)) {
          parentFig.remove();
        } else {
          img.remove();
        }
        selectedImgRef.current = null;
        syncFromDom();
        onContextChange({ inTable: false, hasSelectedImage: false });
      }
    };

    const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
      if (isLocked) return;
      const target = e.target as HTMLElement | null;
      if (target && target.tagName === 'IMG' && editorRef.current?.contains(target)) {
        clearImageSelection();
        const imgEl = target as HTMLImageElement;
        imgEl.setAttribute('data-agear-selected', 'true');
        selectedImgRef.current = imgEl;
        onContextChange({ inTable: false, hasSelectedImage: true });
        return;
      }
      clearImageSelection();
      detectContext();
    };

    const sanitizedReadOnlyHtml = useMemo(() => sanitizeSlideHtml(page.html || ''), [page.html]);
    const hasInlineImg = /<img\b/i.test(page.html || '');
    const showFallbackImage = pageIndex === 0 && !!fallbackImageUrl && !hasInlineImg;
    const slideTheme = useMemo(() => resolveSlideTheme(settings), [settings]);
    const surfaceStyle = useMemo(() => getSlideSurfaceStyle(slideTheme), [slideTheme]);

    return (
      <div
        ref={outerRef}
        className="relative w-full overflow-hidden shadow-sm"
        style={{ aspectRatio: `${dim.canvasW} / ${dim.canvasH}`, backgroundColor: slideTheme.backgroundColor }}
      >
        <div
          className="relative origin-top-left flex flex-col overflow-hidden"
          style={{
            width: `${dim.canvasW}px`,
            height: `${dim.canvasH}px`,
            transform: `scale(${scale})`,
            ...surfaceStyle,
          }}
        >
          {slideTheme.backgroundImageDataUrl && (
            <img
              src={slideTheme.backgroundImageDataUrl}
              alt=""
              className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
              style={{ opacity: slideTheme.backgroundImageOpacity }}
            />
          )}

          {/* PPT Slide Top Header */}
          {slideTheme.showHeaderBar && (
            <div
              className="relative z-10 shrink-0 px-7 flex items-center justify-between select-none"
              style={{
                height: '52px',
                backgroundColor: slideTheme.headerBgColor,
                color: slideTheme.headerTextColor,
                borderBottom: slideTheme.showAccentBar ? `4px solid ${accentColor}` : 'none',
              }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-[16px] font-extrabold tracking-tight shrink-0">
                  A.GEAR
                </span>
                <span className="w-px h-4 opacity-35 bg-current shrink-0" />
                <span className="text-[14px] font-semibold truncate opacity-95">
                  {itemTitle || '제목 없음'}
                </span>
                {groupName?.trim() && (
                  <span className="text-[11px] font-medium opacity-75 shrink-0">
                    · {groupName.trim()}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {showCi && settings?.ciLogoDataUrl && (
                  <img
                    src={settings.ciLogoDataUrl}
                    alt="CI"
                    referrerPolicy="no-referrer"
                    className="h-7 w-auto max-w-[90px] object-contain"
                  />
                )}
                <span className="text-[12px] font-mono tabular-nums opacity-80">
                  {pageIndex + 1} / {totalPages}
                </span>
              </div>
            </div>
          )}

          {/* Slide Subtitle: Pure heading in Viewer Mode, direct inline input in Edit Mode */}
          {isLocked ? (
            page.title?.trim() ? (
              <div className="relative z-10 shrink-0 px-7 pt-3.5 pb-1">
                <div
                  className="text-[20px] font-extrabold tracking-tight border-b pb-1.5"
                  style={{
                    color: slideTheme.isDarkBackground ? '#f8fafc' : '#0f172a',
                    borderColor: slideTheme.isDarkBackground ? 'rgba(148,163,184,0.28)' : '#e2e8f0',
                  }}
                >
                  {page.title.trim()}
                </div>
              </div>
            ) : null
          ) : (
            <div className="relative z-10 shrink-0 px-7 pt-3.5 pb-1">
              <input
                type="text"
                maxLength={120}
                value={page.title || ''}
                onChange={(e) => onChangeTitle(e.target.value)}
                placeholder="슬라이드 소제목을 클릭해서 입력 (선택)"
                style={{
                  color: slideTheme.isDarkBackground ? '#f8fafc' : '#0f172a',
                  borderColor: slideTheme.isDarkBackground ? 'rgba(148,163,184,0.28)' : '#e2e8f0',
                }}
                className="w-full text-[20px] font-extrabold placeholder:text-slate-400/70 placeholder:font-semibold tracking-tight bg-transparent border-b focus:border-blue-500 pb-1.5 focus:outline-none transition-colors"
              />
            </div>
          )}

          {/* Slide Canvas Body: Clean read-only HTML in Viewer Mode, WYSIWYG contentEditable in Edit Mode */}
          <div className="relative z-10 flex-1 min-h-0 px-7 py-3.5 overflow-y-auto flex gap-5">
            <div className={showFallbackImage ? 'flex-1 min-w-0 h-full' : 'w-full h-full'}>
              {isLocked ? (
                sanitizedReadOnlyHtml.trim() ? (
                  <div
                    style={{ color: slideTheme.isDarkBackground ? '#f1f5f9' : '#0f172a' }}
                    className="agear-slide-html"
                    dangerouslySetInnerHTML={{ __html: sanitizedReadOnlyHtml }}
                  />
                ) : (
                  <div className="h-full flex items-center justify-center opacity-40 text-[15px] font-medium select-none">
                    작성된 슬라이드 내용이 없습니다.
                  </div>
                )
              ) : (
                <div
                  ref={editorRef}
                  contentEditable
                  suppressContentEditableWarning
                  data-placeholder="여기를 클릭해 파워포인트처럼 바로 텍스트를 입력하거나, 상단 도구모음에서 표·2단 카드·공식 박스·이미지를 추가하세요. (스크린샷 Ctrl+V 붙여넣기 지원)"
                  onInput={syncFromDom}
                  onBlur={() => {
                    syncFromDom();
                  }}
                  onKeyUp={detectContext}
                  onMouseUp={detectContext}
                  onClick={handleCanvasClick}
                  onKeyDown={handleKeyDown}
                  onPaste={handlePaste}
                  style={{ color: slideTheme.isDarkBackground ? '#f1f5f9' : '#0f172a' }}
                  className="agear-slide-html agear-slide-editable"
                />
              )}
            </div>

            {showFallbackImage && fallbackImageUrl && (
              <div className="w-[34%] shrink-0 flex items-center justify-center bg-slate-50/90 border border-slate-200 rounded-lg p-3 overflow-hidden select-none">
                <img
                  src={fallbackImageUrl}
                  alt={itemTitle}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-full object-contain rounded"
                />
              </div>
            )}
          </div>

          {/* Slide Footer */}
          {slideTheme.showFooter && (
            <div
              className="relative z-10 shrink-0 px-7 py-2 border-t flex items-center justify-between text-[11px] select-none"
              style={{
                borderColor: slideTheme.isDarkBackground ? 'rgba(148,163,184,0.22)' : '#f1f5f9',
                color: '#94a3b8',
              }}
            >
              <span>{slideTheme.footerText}</span>
              <span className="font-mono tabular-nums">
                {slideSize} · Page {pageIndex + 1} / {totalPages}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }
);
InteractivePptSlideCanvas.displayName = 'InteractivePptSlideCanvas';

export const BasicHtmlSlideEditor: React.FC<BasicHtmlSlideEditorProps> = ({
  item,
  settings,
  isLocked = false,
  onUpdate,
  onOpenImageModal,
  onExportPpt,
  onExportPdf,
  requireUnlock,
}) => {
  const pages = useMemo(() => getNoteSlidePages(item), [item]);
  const slideSize: NoteSlideSize = item.slideSize === '4:3' ? '4:3' : '16:9';
  const dim = getSlideDimensions(slideSize);

  const [activeIndex, setActiveIndex] = useState(0);
  const [slideDirection, setSlideDirection] = useState<1 | -1>(1);
  const [transitionStyle, setTransitionStyle] = useState<SlideTransitionStyle>('slide');
  const [viewMode, setViewMode] = useState<EditorViewMode>('visual');
  const [exportingPpt, setExportingPpt] = useState(false);
  const [openPopover, setOpenPopover] = useState<'color' | 'highlight' | 'size' | null>(null);
  const [canvasContext, setCanvasContext] = useState({ inTable: false, hasSelectedImage: false });
  const prefersReducedMotion = useReducedMotion();
  const effectiveTransition: SlideTransitionStyle = prefersReducedMotion ? 'none' : transitionStyle;
  const effectiveViewMode: EditorViewMode = isLocked ? 'visual' : viewMode;

  const stripRef = useRef<HTMLDivElement | null>(null);
  const slideCardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const canvasRef = useRef<InteractiveSlideHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const safeIndex = Math.min(Math.max(0, activeIndex), Math.max(0, pages.length - 1));
  const activePage = pages[safeIndex] || pages[0];

  useEffect(() => {
    if (activeIndex !== safeIndex) {
      setActiveIndex(safeIndex);
    }
  }, [activeIndex, safeIndex]);

  useEffect(() => {
    const closePop = () => setOpenPopover(null);
    if (!openPopover) return;
    window.addEventListener('click', closePop);
    return () => window.removeEventListener('click', closePop);
  }, [openPopover]);

  const scrollSlideIntoView = (targetIdx: number) => {
    window.requestAnimationFrame(() => {
      const card = slideCardRefs.current[targetIdx];
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      } else if (stripRef.current) {
        stripRef.current.scrollTo({
          left: stripRef.current.scrollWidth,
          behavior: 'smooth',
        });
      }
    });
  };

  const commitPages = useCallback(
    (nextPages: NoteSlidePage[], nextSize: NoteSlideSize = slideSize) => {
      const trimmedPages = nextPages.slice(0, 30);
      onUpdate({
        htmlPages: trimmedPages,
        slideSize: nextSize,
        content: extractPlainTextFromPages(trimmedPages),
      });
    },
    [onUpdate, slideSize]
  );

  const handleSelectPage = (idx: number) => {
    const clamped = Math.min(Math.max(0, idx), pages.length - 1);
    if (clamped !== safeIndex) {
      setSlideDirection(clamped > safeIndex ? 1 : -1);
    }
    setActiveIndex(clamped);
    scrollSlideIntoView(clamped);
  };

  const handleAddPageRight = (afterIdx: number) => {
    if (pages.length >= 30) return;
    requireUnlock(() => {
      const insertAt = Math.min(Math.max(0, afterIdx + 1), pages.length);
      const newPage: NoteSlidePage = {
        id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: '',
        html: '',
      };
      const next = [...pages];
      next.splice(insertAt, 0, newPage);
      setSlideDirection(1);
      commitPages(next);
      setActiveIndex(insertAt);
      scrollSlideIntoView(insertAt);
    }, '새 슬라이드 페이지를 추가하려면 비밀번호를 입력하세요.');
  };

  const handleDuplicatePage = (idx: number) => {
    if (pages.length >= 30) return;
    requireUnlock(() => {
      const src = pages[idx];
      if (!src) return;
      const copy: NoteSlidePage = {
        id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: src.title ? `${src.title} (복사)` : '',
        html: src.html,
      };
      const next = [...pages];
      next.splice(idx + 1, 0, copy);
      setSlideDirection(1);
      commitPages(next);
      setActiveIndex(idx + 1);
      scrollSlideIntoView(idx + 1);
    }, '슬라이드 페이지를 복제하려면 비밀번호를 입력하세요.');
  };

  const handleDeletePage = (idx: number) => {
    if (pages.length <= 1) return;
    requireUnlock(() => {
      const next = pages.filter((_, i) => i !== idx);
      setSlideDirection(-1);
      commitPages(next);
      const nextIdx = Math.min(idx, next.length - 1);
      setActiveIndex(nextIdx);
      scrollSlideIntoView(nextIdx);
    }, '슬라이드 페이지를 삭제하려면 비밀번호를 입력하세요.');
  };

  const handleMovePage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= pages.length) return;
    requireUnlock(() => {
      const next = [...pages];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      setSlideDirection(dir);
      commitPages(next);
      setActiveIndex(target);
      scrollSlideIntoView(target);
    }, '슬라이드 순서를 이동하려면 비밀번호를 입력하세요.');
  };

  const handleUpdateActivePage = useCallback(
    (patch: Partial<NoteSlidePage>) => {
      requireUnlock(() => {
        const next = pages.map((p, i) => (i === safeIndex ? { ...p, ...patch } : p));
        commitPages(next);
      }, '슬라이드 내용을 수정하려면 비밀번호를 입력하세요.');
    },
    [pages, safeIndex, commitPages, requireUnlock]
  );

  const handleChangeSlideSize = (nextSize: NoteSlideSize) => {
    if (nextSize === slideSize) return;
    requireUnlock(() => {
      commitPages(pages, nextSize);
    }, 'PPT 페이지 사이즈를 변경하려면 비밀번호를 입력하세요.');
  };

  const insertHtmlInCodeTextarea = (snippetHtml: string) => {
    requireUnlock(() => {
      const ta = textareaRef.current;
      const current = activePage.html || '';
      let nextHtml = '';
      if (ta && typeof ta.selectionStart === 'number') {
        const start = ta.selectionStart;
        const end = ta.selectionEnd ?? start;
        const prefix = current.slice(0, start);
        const suffix = current.slice(end);
        const spacerBefore = prefix.length > 0 && !prefix.endsWith('\n') ? '\n' : '';
        const spacerAfter = suffix.length > 0 && !suffix.startsWith('\n') ? '\n' : '';
        nextHtml = `${prefix}${spacerBefore}${snippetHtml}${spacerAfter}${suffix}`;
      } else {
        nextHtml = current.trim() ? `${current}\n\n${snippetHtml}` : snippetHtml;
      }
      const next = pages.map((p, i) => (i === safeIndex ? { ...p, html: nextHtml } : p));
      commitPages(next);
    }, 'HTML 템플릿을 삽입하려면 비밀번호를 입력하세요.');
  };

  const handleInsertAttachedImage = () => {
    if (!item.imageUrl) {
      requireUnlock(() => onOpenImageModal(), '이미지를 첨부하려면 비밀번호를 입력하세요.');
      return;
    }
    if (viewMode === 'code') {
      const safeAlt = escapeHtmlText(item.title || '첨부 이미지');
      insertHtmlInCodeTextarea(
        `<figure style="text-align:center; margin:8px 0;">\n  <img src="${item.imageUrl}" alt="${safeAlt}" style="width:60%; max-height:280px; margin:0 auto;" />\n</figure>`
      );
    } else {
      canvasRef.current?.insertImageDataUrl(item.imageUrl, item.title);
    }
  };

  const handleUploadDirectImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const dataUrl = await resizeImageFileToDataUrl(file);
      if (viewMode === 'code') {
        const safeAlt = escapeHtmlText(file.name.replace(/\.[^.]+$/, '') || '슬라이드 이미지');
        insertHtmlInCodeTextarea(
          `<figure style="text-align:center; margin:8px 0;">\n  <img src="${dataUrl}" alt="${safeAlt}" style="width:60%; max-height:280px; margin:0 auto;" />\n</figure>`
        );
      } else {
        canvasRef.current?.insertImageDataUrl(dataUrl, file.name.replace(/\.[^.]+$/, ''));
      }
    } catch {
      // Ignore invalid image file
    }
  };

  const handleTriggerPpt = async () => {
    setExportingPpt(true);
    try {
      await Promise.resolve(onExportPpt());
    } finally {
      setExportingPpt(false);
    }
  };

  const preventFocusLoss = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  const ribbonBtnClass =
    'p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-50 transition-colors cursor-pointer shrink-0';

  const ribbonChipBtnClass =
    'inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/80 hover:bg-blue-50 dark:hover:bg-blue-950/50 hover:text-blue-700 dark:hover:text-blue-300 border border-slate-200 dark:border-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0';

  const handleSlideTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleSlideTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || e.changedTouches.length !== 1 || pages.length <= 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0 && safeIndex < pages.length - 1) {
        handleSelectPage(safeIndex + 1);
      } else if (dx > 0 && safeIndex > 0) {
        handleSelectPage(safeIndex - 1);
      }
    }
  };

  return (
    <div className="space-y-3">
      {/* Hidden Direct Slide Image Upload Input (Edit Mode Only) */}
      {!isLocked && (
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleUploadDirectImage(e)}
          className="hidden"
        />
      )}

      {/* Top Bar: Clean Minimal Viewer Bar when Locked, Full Studio Bar when Unlocked */}
      {isLocked ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 bg-slate-50/80 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 overflow-hidden">
              <button
                type="button"
                onClick={() => handleSelectPage(safeIndex - 1)}
                disabled={safeIndex <= 0}
                title="이전 페이지"
                className="p-2 sm:p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
              <span className="px-2.5 text-[11px] font-mono tabular-nums font-bold text-slate-800 dark:text-slate-100">
                {safeIndex + 1} / {pages.length}
              </span>
              <button
                type="button"
                onClick={() => handleSelectPage(safeIndex + 1)}
                disabled={safeIndex >= pages.length - 1}
                title="다음 페이지"
                className="p-2 sm:p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
            </div>
            <span className="hidden sm:inline text-[11px] font-mono text-slate-400">
              {slideSize}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleTriggerPpt}
              disabled={exportingPpt}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-orange-700 dark:text-orange-300 bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800 rounded-lg hover:bg-orange-100 dark:hover:bg-orange-950/70 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              title="이 항목만 PowerPoint(.pptx) 파일로 출력"
            >
              <Presentation className="w-3.5 h-3.5" />
              <span>{exportingPpt ? '생성중...' : 'PPT'}</span>
            </button>
            <button
              type="button"
              onClick={onExportPdf}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/70 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="이 항목만 PPT 페이지 규격 PDF로 인쇄/저장"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={() =>
                requireUnlock(() => {}, '슬라이드 편집 모드로 전환하려면 비밀번호를 입력하세요.')
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="비밀번호를 입력해 슬라이드 편집 모드로 전환"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>편집</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl">
          {/* Left: Slide Navigation & Page Add */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 overflow-hidden">
              <button
                type="button"
                onClick={() => handleSelectPage(safeIndex - 1)}
                disabled={safeIndex <= 0}
                title="이전 페이지"
                className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-2.5 text-[11px] font-mono tabular-nums font-bold text-slate-800 dark:text-slate-100">
                {safeIndex + 1} / {pages.length}
              </span>
              <button
                type="button"
                onClick={() => handleSelectPage(safeIndex + 1)}
                disabled={safeIndex >= pages.length - 1}
                title="다음 페이지"
                className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleAddPageRight(safeIndex)}
              disabled={pages.length >= 30}
              style={{ backgroundColor: 'var(--agear-accent)' }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white rounded-lg hover:opacity-90 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
              title="현재 페이지 오른쪽에 다음 슬라이드 추가"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>다음 페이지 추가</span>
            </button>

            <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 overflow-hidden">
              <button
                type="button"
                onClick={() => handleMovePage(safeIndex, -1)}
                disabled={safeIndex <= 0}
                title="현재 페이지 왼쪽으로 이동"
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleMovePage(safeIndex, 1)}
                disabled={safeIndex >= pages.length - 1}
                title="현재 페이지 오른쪽으로 이동"
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <span className="w-px h-4 bg-slate-200 dark:bg-slate-700" />
              <button
                type="button"
                onClick={() => handleDuplicatePage(safeIndex)}
                disabled={pages.length >= 30}
                title="현재 페이지 복제"
                className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleDeletePage(safeIndex)}
                disabled={pages.length <= 1}
                title="현재 페이지 삭제"
                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Right: PPT Slide Ratio + Mode Switcher + Dedicated PPT/PDF Export */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Slide Transition Effect Selector */}
            <div
              className="hidden sm:inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 p-0.5 text-[11px]"
              title="페이지 전환 애니메이션 효과"
            >
              {(
                [
                  { key: 'slide', label: '슬라이딩' },
                  { key: 'fade', label: '페이드' },
                  { key: 'none', label: '없음' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setTransitionStyle(opt.key)}
                  className={`px-2 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    transitionStyle === opt.key
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div
              className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 p-0.5 text-[11px]"
              title="PPT 슬라이드 페이지 비율"
            >
              {(['16:9', '4:3'] as const).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => handleChangeSlideSize(ratio)}
                  className={`px-2 py-1 rounded-md font-mono font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    slideSize === ratio
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {ratio}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setViewMode('visual')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  effectiveViewMode === 'visual'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <PenLine className="w-3 h-3" />
                <span>슬라이드 편집</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('split')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  effectiveViewMode === 'split'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Columns2 className="w-3 h-3" />
                <span>HTML 분할</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('code')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  effectiveViewMode === 'code'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Code2 className="w-3 h-3" />
                <span>HTML 코드</span>
              </button>
            </div>

            <div className="inline-flex items-center gap-1 pl-1.5 border-l border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={handleTriggerPpt}
                disabled={exportingPpt}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-orange-700 dark:text-orange-300 bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800 rounded-lg hover:bg-orange-100 dark:hover:bg-orange-950/70 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                title="이 항목만 PowerPoint(.pptx) 파일로 출력"
              >
                <Presentation className="w-3.5 h-3.5" />
                <span>{exportingPpt ? '생성중...' : 'PPT 출력'}</span>
              </button>
              <button
                type="button"
                onClick={onExportPdf}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/70 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title="이 항목만 PPT 페이지 규격 PDF로 인쇄/저장"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>PDF 출력</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Horizontal Left-to-Right PPT Slide Filmstrip (Hidden in Viewer Mode when single page) */}
      {(!isLocked || pages.length > 1) && (
        <div className="space-y-1">
          {!isLocked && (
            <div className="flex items-center justify-between text-[10.5px] text-slate-500 dark:text-slate-400 px-0.5">
              <span>
                {dim.label} · {pages.length}장 · 클릭하여 슬라이드 전환
              </span>
              <span className="font-mono tabular-nums text-[10.5px]">
                Page {safeIndex + 1} / {pages.length}
              </span>
            </div>
          )}

          <div
            ref={stripRef}
            className="flex flex-row items-stretch gap-1.5 overflow-x-auto no-scrollbar pb-0.5 snap-x"
          >
            {pages.map((page, idx) => {
              const isSelected = idx === safeIndex;
              const cardWidthClass =
                slideSize === '16:9'
                  ? 'w-[84px] sm:w-[108px]'
                  : 'w-[76px] sm:w-[95px]';

              return (
                <div
                  key={page.id}
                  ref={(el) => {
                    slideCardRefs.current[idx] = el;
                  }}
                  onClick={() => handleSelectPage(idx)}
                  title={`P${String(idx + 1).padStart(2, '0')} · ${page.title?.trim() || (page.html.trim() ? '슬라이드' : '빈 페이지')}`}
                  className={`shrink-0 snap-start rounded-md border transition-all cursor-pointer overflow-hidden bg-white dark:bg-slate-900 ${cardWidthClass} ${
                    isSelected
                      ? 'border-blue-600 ring-1 ring-blue-500/40 shadow-xs'
                      : 'border-slate-200 dark:border-slate-700 hover:border-blue-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[9px] leading-tight">
                    <span
                      className={`font-mono tabular-nums font-bold shrink-0 ${
                        isSelected ? 'text-blue-700 dark:text-blue-300' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      P{String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 truncate min-w-0">
                      {page.title?.trim() || (page.html.trim() ? '슬라이드' : '빈 페이지')}
                    </span>
                  </div>
                  <ReadOnlyPptThumbnail
                    itemTitle={item.title}
                    groupName={item.groupName}
                    page={page}
                    pageIndex={idx}
                    totalPages={pages.length}
                    slideSize={slideSize}
                    fallbackImageUrl={item.imageUrl}
                    settings={settings}
                  />
                </div>
              );
            })}

            {!isLocked && pages.length < 30 && (
              <button
                type="button"
                onClick={() => handleAddPageRight(pages.length - 1)}
                className="shrink-0 snap-start w-[68px] sm:w-[80px] rounded-md border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 transition-colors flex flex-col items-center justify-center gap-0.5 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-300 cursor-pointer px-1"
                title="오른쪽에 새 PPT 페이지 추가"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="text-[9.5px] font-semibold whitespace-nowrap leading-tight">다음 페이지</span>
                <span className="text-[8.5px] font-mono tabular-nums opacity-75 leading-tight">
                  P{String(pages.length + 1).padStart(2, '0')}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* PowerPoint-Style Direct Slide Formatting Ribbon (Edit Mode Only, Visual & Split Modes) */}
      {!isLocked && effectiveViewMode !== 'code' && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1 p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            {/* Undo / Redo */}
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.execFormat('undo')}
              title="실행 취소 (Ctrl+Z)"
              className={ribbonBtnClass}
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.execFormat('redo')}
              title="다시 실행 (Ctrl+Y)"
              className={ribbonBtnClass}
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>

            <span className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

            {/* Headings & Paragraph */}
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.execFormat('formatBlock', 'H1')}
              title="큰 제목 (H1)"
              className={ribbonBtnClass}
            >
              <Heading1 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.execFormat('formatBlock', 'H2')}
              title="섹션 제목 (H2)"
              className={ribbonBtnClass}
            >
              <Heading2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.execFormat('formatBlock', 'H3')}
              title="소제목 (H3)"
              className={ribbonBtnClass}
            >
              <Heading3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.execFormat('formatBlock', 'P')}
              title="일반 본문 (P)"
              className="px-1.5 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer whitespace-nowrap shrink-0"
            >
              본문
            </button>

            <span className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

            {/* Font Size Popover */}
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => setOpenPopover((p) => (p === 'size' ? null : 'size'))}
                title="글자 크기"
                className={`${ribbonBtnClass} inline-flex items-center gap-0.5`}
              >
                <Type className="w-3.5 h-3.5" />
              </button>
              {openPopover === 'size' && (
                <div className="absolute left-0 top-full mt-1 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg p-1 flex flex-col gap-0.5 min-w-[100px]">
                  {FONT_SIZE_PRESETS.map((sz) => (
                    <button
                      key={sz.px}
                      type="button"
                      onMouseDown={preventFocusLoss}
                      onClick={() => {
                        canvasRef.current?.applyInlineStyle('fontSize', sz.px);
                        setOpenPopover(null);
                      }}
                      className="flex items-center justify-between px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded cursor-pointer whitespace-nowrap"
                    >
                      <span>{sz.label}</span>
                      <span className="font-mono text-[10px] text-slate-400">{sz.px}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Inline Styles */}
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.execFormat('bold')}
              title="굵게 (Ctrl+B)"
              className={ribbonBtnClass}
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.execFormat('italic')}
              title="기울임 (Ctrl+I)"
              className={ribbonBtnClass}
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.execFormat('underline')}
              title="밑줄 (Ctrl+U)"
              className={ribbonBtnClass}
            >
              <Underline className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.execFormat('strikeThrough')}
              title="취소선"
              className={ribbonBtnClass}
            >
              <Strikethrough className="w-3.5 h-3.5" />
            </button>

            {/* Text Color Popover */}
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => setOpenPopover((p) => (p === 'color' ? null : 'color'))}
                title="글자 색상"
                className={ribbonBtnClass}
              >
                <Palette className="w-3.5 h-3.5" />
              </button>
              {openPopover === 'color' && (
                <div className="absolute left-0 top-full mt-1 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg p-2 flex items-center gap-1.5">
                  {TEXT_COLOR_SWATCHES.map((sw) => (
                    <button
                      key={sw.value}
                      type="button"
                      title={sw.label}
                      onMouseDown={preventFocusLoss}
                      onClick={() => {
                        canvasRef.current?.applyInlineStyle('color', sw.value);
                        setOpenPopover(null);
                      }}
                      className="w-5 h-5 rounded-full border border-slate-300 dark:border-slate-600 cursor-pointer hover:scale-110 transition-transform"
                      style={{ backgroundColor: sw.value }}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Highlight Color Popover */}
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => setOpenPopover((p) => (p === 'highlight' ? null : 'highlight'))}
                title="배경 강조색"
                className={ribbonBtnClass}
              >
                <Highlighter className="w-3.5 h-3.5" />
              </button>
              {openPopover === 'highlight' && (
                <div className="absolute left-0 top-full mt-1 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg p-2 flex items-center gap-1.5">
                  {HIGHLIGHT_SWATCHES.map((sw) => (
                    <button
                      key={sw.value}
                      type="button"
                      title={sw.label}
                      onMouseDown={preventFocusLoss}
                      onClick={() => {
                        canvasRef.current?.applyInlineStyle('backgroundColor', sw.value);
                        setOpenPopover(null);
                      }}
                      className="w-5 h-5 rounded-full border border-slate-300 dark:border-slate-600 cursor-pointer hover:scale-110 transition-transform flex items-center justify-center text-[9px] text-slate-500"
                      style={{ backgroundColor: sw.value === 'transparent' ? '#ffffff' : sw.value }}
                    >
                      {sw.value === 'transparent' ? '×' : ''}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.execFormat('removeFormat')}
              title="서식 지우기"
              className={ribbonBtnClass}
            >
              <RemoveFormatting className="w-3.5 h-3.5" />
            </button>

            <span className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

            {/* Alignment */}
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.execFormat('justifyLeft')}
              title="왼쪽 정렬"
              className={ribbonBtnClass}
            >
              <AlignLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.execFormat('justifyCenter')}
              title="가운데 정렬"
              className={ribbonBtnClass}
            >
              <AlignCenter className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.execFormat('justifyRight')}
              title="오른쪽 정렬"
              className={ribbonBtnClass}
            >
              <AlignRight className="w-3.5 h-3.5" />
            </button>

            <span className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

            {/* Lists */}
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.execFormat('insertUnorderedList')}
              title="글머리 기호 목록"
              className={ribbonBtnClass}
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.execFormat('insertOrderedList')}
              title="번호 매기기 목록"
              className={ribbonBtnClass}
            >
              <ListOrdered className="w-3.5 h-3.5" />
            </button>

            <span className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

            {/* Direct Slide Object Insertion Buttons */}
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.insertHtmlBlock(DEFAULT_TWO_COL_HTML)}
              title="좌우 2단 비교 카드 삽입"
              className={ribbonChipBtnClass}
            >
              <LayoutPanelLeft className="w-3 h-3" />
              <span>2단 카드</span>
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.insertHtmlBlock(DEFAULT_TABLE_HTML)}
              title="편집 가능한 3×3 표 삽입"
              className={ribbonChipBtnClass}
            >
              <Table2 className="w-3 h-3" />
              <span>표</span>
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.insertHtmlBlock(DEFAULT_FORMULA_HTML)}
              title="공식/수식 강조 박스 삽입"
              className={ribbonChipBtnClass}
            >
              <span>공식 박스</span>
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.insertHtmlBlock(DEFAULT_CALLOUT_HTML)}
              title="체크포인트 강조 박스 삽입"
              className={ribbonChipBtnClass}
            >
              <span>체크 박스</span>
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() => canvasRef.current?.insertHtmlBlock('<hr /><p><br /></p>')}
              title="가로 구분선 삽입"
              className={ribbonBtnClass}
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={preventFocusLoss}
              onClick={() =>
                requireUnlock(() => fileInputRef.current?.click(), '이미지를 삽입하려면 비밀번호를 입력하세요.')
              }
              title="PC에서 이미지 파일을 선택해 슬라이드에 바로 삽입"
              className={ribbonChipBtnClass}
            >
              <Upload className="w-3 h-3" />
              <span>이미지 삽입</span>
            </button>
            {item.imageUrl && (
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={handleInsertAttachedImage}
                title="항목 대표 첨부 이미지를 현재 슬라이드에 삽입"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-950/70 border border-blue-200 dark:border-blue-800 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <ImagePlus className="w-3 h-3" />
                <span>첨부 이미지</span>
              </button>
            )}
          </div>

          {/* Contextual Table Editing Bar (visible when cursor is inside a table on the slide) */}
          {canvasContext.inTable && (
            <div className="flex flex-wrap items-center gap-1.5 px-3 py-1.5 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg text-[11px]">
              <span className="font-semibold text-blue-800 dark:text-blue-200 mr-1">
                표 편집
              </span>
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => canvasRef.current?.tableAction('addRow')}
                className="px-2 py-0.5 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded text-slate-700 dark:text-slate-200 hover:bg-blue-100 dark:hover:bg-blue-900 cursor-pointer whitespace-nowrap"
              >
                + 행 추가
              </button>
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => canvasRef.current?.tableAction('addCol')}
                className="px-2 py-0.5 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded text-slate-700 dark:text-slate-200 hover:bg-blue-100 dark:hover:bg-blue-900 cursor-pointer whitespace-nowrap"
              >
                + 열 추가
              </button>
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => canvasRef.current?.tableAction('delRow')}
                className="px-2 py-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-600 dark:text-slate-300 hover:text-rose-600 cursor-pointer whitespace-nowrap"
              >
                행 삭제
              </button>
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => canvasRef.current?.tableAction('delCol')}
                className="px-2 py-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-600 dark:text-slate-300 hover:text-rose-600 cursor-pointer whitespace-nowrap"
              >
                열 삭제
              </button>
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => canvasRef.current?.tableAction('delTable')}
                className="px-2 py-0.5 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer whitespace-nowrap"
              >
                표 삭제
              </button>
            </div>
          )}

          {/* Contextual Image Sizing & Alignment Bar (visible when an image on the slide is clicked) */}
          {canvasContext.hasSelectedImage && (
            <div className="flex flex-wrap items-center gap-1.5 px-3 py-1.5 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg text-[11px]">
              <span className="font-semibold text-blue-800 dark:text-blue-200 mr-1">
                선택된 이미지 크기
              </span>
              {IMAGE_WIDTH_PRESETS.map((w) => (
                <button
                  key={w}
                  type="button"
                  onMouseDown={preventFocusLoss}
                  onClick={() => canvasRef.current?.imageAction({ width: w })}
                  className="px-2 py-0.5 font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded text-slate-700 dark:text-slate-200 hover:bg-blue-100 dark:hover:bg-blue-900 cursor-pointer"
                >
                  {w}
                </button>
              ))}
              <span className="w-px h-3.5 bg-blue-200 dark:bg-blue-800 mx-0.5" />
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => canvasRef.current?.imageAction({ align: 'left' })}
                className="px-2 py-0.5 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded text-slate-700 dark:text-slate-200 hover:bg-blue-100 cursor-pointer"
              >
                왼쪽
              </button>
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => canvasRef.current?.imageAction({ align: 'center' })}
                className="px-2 py-0.5 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded text-slate-700 dark:text-slate-200 hover:bg-blue-100 cursor-pointer"
              >
                가운데
              </button>
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => canvasRef.current?.imageAction({ align: 'right' })}
                className="px-2 py-0.5 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded text-slate-700 dark:text-slate-200 hover:bg-blue-100 cursor-pointer"
              >
                오른쪽
              </button>
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={() => canvasRef.current?.imageAction({ remove: true })}
                className="px-2 py-0.5 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded text-rose-600 dark:text-rose-300 hover:bg-rose-50 cursor-pointer ml-auto"
              >
                이미지 삭제
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Stage: Visual Slide Viewer/Editor / Split HTML+Slide / Code Only */}
      {effectiveViewMode === 'visual' && (
        <div
          onTouchStart={handleSlideTouchStart}
          onTouchEnd={handleSlideTouchEnd}
          className="bg-slate-100/90 dark:bg-slate-950/90 border border-slate-200 dark:border-slate-800 rounded-xl p-1.5 sm:p-5 flex flex-col items-center overflow-hidden"
        >
          <div
            className="w-full overflow-hidden rounded-lg border border-slate-300 dark:border-slate-700 shadow-md bg-white"
            style={{ maxWidth: `${dim.canvasW}px` }}
          >
            <AnimatePresence mode="wait" custom={slideDirection} initial={false}>
              <motion.div
                key={activePage.id}
                custom={slideDirection}
                variants={SLIDE_TRANSITION_VARIANTS[effectiveTransition]}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{
                  duration: effectiveTransition === 'none' ? 0 : 0.2,
                  ease: [0.16, 1, 0.3, 1],
                }}
              >
                <InteractivePptSlideCanvas
                  ref={canvasRef}
                  itemTitle={item.title}
                  groupName={item.groupName}
                  page={activePage}
                  pageIndex={safeIndex}
                  totalPages={pages.length}
                  slideSize={slideSize}
                  fallbackImageUrl={item.imageUrl}
                  settings={settings}
                  isLocked={isLocked}
                  onRequestUnlock={() =>
                    requireUnlock(() => {}, '슬라이드를 편집하려면 비밀번호를 입력하세요.')
                  }
                  onChangeTitle={(nextTitle) => handleUpdateActivePage({ title: nextTitle })}
                  onChangeHtml={(nextHtml) => handleUpdateActivePage({ html: nextHtml })}
                  onContextChange={setCanvasContext}
                />
              </motion.div>
            </AnimatePresence>
          </div>
          {!isLocked && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between w-full text-[11px] text-slate-500 dark:text-slate-400 gap-2" style={{ maxWidth: `${dim.canvasW}px` }}>
              <span>
                슬라이드 내부를 클릭해 바로 편집할 수 있습니다 · 스크린샷은 Ctrl+V로 즉시 붙여넣기
              </span>
              <span className="font-mono tabular-nums">
                {dim.inW}″ × {dim.inH}″ ({dim.canvasW}×{dim.canvasH}px)
              </span>
            </div>
          )}
        </div>
      )}

      {!isLocked && effectiveViewMode === 'split' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Interactive Live PPT Canvas */}
          <div className="xl:col-span-7 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                슬라이드 직접 편집 (Page {safeIndex + 1} · {slideSize})
              </span>
              <span className="font-mono tabular-nums">
                {dim.inW}″ × {dim.inH}″
              </span>
            </div>
            <div className="rounded-xl border border-slate-300 dark:border-slate-700 overflow-hidden shadow-sm bg-white">
              <AnimatePresence mode="wait" custom={slideDirection} initial={false}>
                <motion.div
                  key={activePage.id}
                  custom={slideDirection}
                  variants={SLIDE_TRANSITION_VARIANTS[effectiveTransition]}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{
                    duration: effectiveTransition === 'none' ? 0 : 0.2,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                >
                  <InteractivePptSlideCanvas
                    ref={canvasRef}
                    itemTitle={item.title}
                    groupName={item.groupName}
                    page={activePage}
                    pageIndex={safeIndex}
                    totalPages={pages.length}
                    slideSize={slideSize}
                    fallbackImageUrl={item.imageUrl}
                    settings={settings}
                    isLocked={isLocked}
                    onRequestUnlock={() =>
                      requireUnlock(() => {}, '슬라이드를 편집하려면 비밀번호를 입력하세요.')
                    }
                    onChangeTitle={(nextTitle) => handleUpdateActivePage({ title: nextTitle })}
                    onChangeHtml={(nextHtml) => handleUpdateActivePage({ html: nextHtml })}
                    onContextChange={setCanvasContext}
                  />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* Synchronized HTML Source Editor */}
          <div className="xl:col-span-5 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                HTML 소스 (실시간 양방향 동기화)
              </span>
              <span className="font-mono tabular-nums">
                {activePage.html.length.toLocaleString()}자
              </span>
            </div>
            <textarea
              ref={textareaRef}
              rows={15}
              value={activePage.html}
              onChange={(e) => handleUpdateActivePage({ html: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Tab') {
                  e.preventDefault();
                  const ta = e.currentTarget;
                  const start = ta.selectionStart;
                  const end = ta.selectionEnd;
                  const nextVal =
                    activePage.html.slice(0, start) + '  ' + activePage.html.slice(end);
                  handleUpdateActivePage({ html: nextVal });
                  window.requestAnimationFrame(() => {
                    ta.selectionStart = ta.selectionEnd = start + 2;
                  });
                }
              }}
              spellCheck={false}
              placeholder="HTML 코드를 직접 입력하거나 좌측 슬라이드에서 편집하세요."
              className="w-full p-3 font-mono text-xs leading-relaxed bg-slate-950 text-slate-100 border border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/40 resize-y"
            />
          </div>
        </div>
      )}

      {!isLocked && effectiveViewMode === 'code' && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 shrink-0">
                Page {safeIndex + 1} 소제목
              </span>
              <input
                type="text"
                maxLength={120}
                value={activePage.title || ''}
                onChange={(e) => handleUpdateActivePage({ title: e.target.value })}
                placeholder="슬라이드 상단 소제목 (선택)"
                className="flex-1 px-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
            <span className="text-[10px] font-mono tabular-nums text-slate-400">
              HTML ({activePage.html.length.toLocaleString()}자)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {SLIDE_HTML_SNIPPETS.map((sn) => (
              <button
                key={sn.id}
                type="button"
                onClick={() => insertHtmlInCodeTextarea(sn.html)}
                title={sn.description}
                className={ribbonChipBtnClass}
              >
                + {sn.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() =>
                requireUnlock(() => fileInputRef.current?.click(), '이미지를 삽입하려면 비밀번호를 입력하세요.')
              }
              className={ribbonChipBtnClass}
            >
              <Upload className="w-3 h-3" />
              <span>이미지 업로드</span>
            </button>
            <button
              type="button"
              onClick={handleInsertAttachedImage}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-950/70 border border-blue-200 dark:border-blue-800 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ImagePlus className="w-3 h-3" />
              <span>{item.imageUrl ? '첨부 이미지 삽입' : '이미지 첨부'}</span>
            </button>
          </div>

          <textarea
            ref={textareaRef}
            rows={16}
            value={activePage.html}
            onChange={(e) => handleUpdateActivePage({ html: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Tab') {
                e.preventDefault();
                const ta = e.currentTarget;
                const start = ta.selectionStart;
                const end = ta.selectionEnd;
                const nextVal =
                  activePage.html.slice(0, start) + '  ' + activePage.html.slice(end);
                handleUpdateActivePage({ html: nextVal });
                window.requestAnimationFrame(() => {
                  ta.selectionStart = ta.selectionEnd = start + 2;
                });
              }
            }}
            spellCheck={false}
            placeholder={`HTML 형식으로 내용을 입력하세요. 예:\n<h2>기어 치형 기초</h2>\n<p>인볼루트 곡선의 기본 원리와 <strong>물림률</strong> 계산식</p>`}
            className="w-full p-3 font-mono text-xs leading-relaxed bg-slate-950 text-slate-100 border border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/40 resize-y"
          />
        </div>
      )}
    </div>
  );
};
