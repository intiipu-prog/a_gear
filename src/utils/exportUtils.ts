import * as XLSX from 'xlsx';
import PptxGenJS from 'pptxgenjs';
import {
  AppData,
  AppSettings,
  ExportFormat,
  GearPart,
  MainMenuKey,
  MfgSubTab,
  NoteItem,
  NoteSlidePage,
  RefSubTab,
  SetSubTab,
  SimSubTab,
} from '../types/gear';
import { calculateGearMetrics, mmToIn } from './gearMath';
import { formatIORoleLabel, getPartGearElements } from './gearPartHelpers';
import {
  getNoteSlidePages,
  getSlideDimensions,
  sanitizeSlideHtml,
} from './htmlSlideUtils';
import { resolveSlideTheme } from './slideTheme';
import {
  exportScreenToHtmlReport,
  exportScreenToPdf,
  exportScreenToPpt,
} from './screenExport';

export interface ExportContext {
  data: AppData;
  activeMenu: MainMenuKey;
  mfgTab?: MfgSubTab;
  simTab: SimSubTab;
  setTab: SetSubTab;
  refTab?: RefSubTab;
  selectedGear?: GearPart;
}

function getDateStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

export function getViewTitle(ctx: ExportContext): string {
  switch (ctx.activeMenu) {
    case 'BASIC':
      return '자료실 — 기어 기초';
    case 'MFG':
      return ctx.mfgTab === 'drawing'
        ? '자료실 — 제조 공정 (도면검토)'
        : '자료실 — 제조 공정 (제작검토)';
    case 'SIM': {
      const subMap: Record<SimSubTab, string> = {
        summary: '작업 — 부품 목록',
        parts: '작업 — 부품 목록',
        design: '작업 — 기어 설계',
        tool: '작업 — 공구 설계',
        heat: '작업 — 열처리 변형',
        comp: '작업 — 가공 보정',
      };
      return subMap[ctx.simTab];
    }
    case 'REF':
      return ctx.refTab === 'class'
        ? '자료실 — 공차 등급'
        : '자료실 — 표준 규격';
    case 'SET': {
      const setMap: Record<SetSubTab, string> = {
        'screen-export': '출력 · 공유 — 화면 내보내기',
        export: '출력 · 공유 — 출력 설정',
        data: '출력 · 공유 — 단일 파일 · 백업',
        github: '출력 · 공유 — GitHub 연동',
        master: '설정 — 마스터 데이터',
        display: '설정 — 표시 설정',
        password: '설정 — 편집 잠금',
        account: '설정 — 계정 · 동기화',
        projects: '설정 — 마스터 데이터 (사업)',
        modules: '설정 — 마스터 데이터 (모듈)',
        parts: '설정 — 마스터 데이터 (부품)',
        lines: '설정 — 표시 설정 (치수선 스타일)',
        shapes: '설정 — 표시 설정 (형상 보관함)',
        color: '설정 — 표시 설정 (색상 · 넘버링)',
        ci: '설정 — 표시 설정 (CI 로고)',
        slides: '설정 — 표시 설정 (슬라이드 배경)',
      };
      return setMap[ctx.setTab];
    }
  }
}

export async function exportCurrentView(format: ExportFormat, ctx: ExportContext): Promise<void> {
  const title = getViewTitle(ctx);
  const subtitle =
    ctx.activeMenu === 'SIM' && ctx.selectedGear
      ? `${ctx.selectedGear.partNumber ? `[${ctx.selectedGear.partNumber}] ` : ''}${ctx.selectedGear.gearName}${
          ctx.selectedGear.specs?.module
            ? ` (m=${ctx.selectedGear.specs.module}, z=${ctx.selectedGear.specs.teeth})`
            : ''
        }`
      : undefined;

  if (format === 'PDF') {
    await exportScreenToPdf({
      title,
      subtitle,
      settings: ctx.data.settings,
    });
    return;
  }

  if (format === 'EXCEL') {
    exportToExcel(ctx);
    return;
  }

  if (format === 'PPT') {
    await exportScreenToPpt({
      title,
      subtitle,
      settings: ctx.data.settings,
    });
    return;
  }

  if (format === 'HTML_REPORT') {
    await exportScreenToHtmlReport({
      title,
      subtitle,
      settings: ctx.data.settings,
    });
    return;
  }

  if (format === 'HTML_APP') {
    const res = await exportStandaloneAppHtml(ctx.data);
    if (!res.ok) {
      await exportScreenToHtmlReport({
        title,
        subtitle,
        settings: ctx.data.settings,
      });
    }
  }
}

function exportToExcel(ctx: ExportContext): void {
  const wb = XLSX.utils.book_new();
  const stamp = getDateStamp();
  const title = getViewTitle(ctx);

  if (ctx.activeMenu === 'BASIC' || ctx.activeMenu === 'MFG') {
    const items = ctx.activeMenu === 'BASIC' ? ctx.data.basicItems : ctx.data.mfgItems;
    const rows = items.map((it, idx) => ({
      순번: idx + 1,
      그룹: (it.groupName || '').trim() || '기본 그룹',
      제목: it.title,
      이미지여부: it.imageUrl ? '있음' : '없음',
      내용: it.content,
      수정일: it.updatedAt,
    }));
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 안내: '등록된 항목이 없습니다.' }]);
    ws['!cols'] = [{ wch: 6 }, { wch: 22 }, { wch: 36 }, { wch: 12 }, { wch: 70 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws, ctx.activeMenu);
  } else if (ctx.activeMenu === 'REF') {
    const rows = ctx.data.refItems.map((it, idx) => ({
      순번: idx + 1,
      규격코드: it.code,
      분류: it.category,
      제목: it.title,
      내용: it.content,
      수정일: it.updatedAt,
    }));
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 안내: '등록된 참조 항목이 없습니다.' }]);
    ws['!cols'] = [{ wch: 6 }, { wch: 24 }, { wch: 16 }, { wch: 36 }, { wch: 70 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws, 'REFERENCE');
  } else if (ctx.activeMenu === 'SIM') {
    if (ctx.simTab === 'summary' || ctx.simTab === 'parts') {
      const rows = ctx.data.gears.flatMap((g, idx) => {
        const elements = getPartGearElements(g);
        return elements.map((el) => {
          const calc = calculateGearMetrics(el.gearType, el.specs);
          return {
            순번: idx + 1,
            사업명: g.project,
            모듈명: g.moduleName,
            부품번호: g.partNumber || '',
            부품명: g.gearName,
            기어명: el.label,
            종류: el.gearType,
            모듈_m: el.specs.module,
            잇수_z: el.specs.teeth,
            압력각_deg: el.specs.pressureAngle,
            피치원경_mm: Number(calc.pitchDiameter.toFixed(3)),
            이끝원경_mm: Number(calc.tipDiameter.toFixed(3)),
            이두께_mm: Number(calc.toothThickness.toFixed(4)),
            오버핀_mm: Number(calc.overPinMeasurement.toFixed(4)),
            인풋_아웃풋: formatIORoleLabel(g.ioInfo) || '-',
            열처리항목수: g.heatEntries.length,
          };
        });
      });
      const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 안내: '등록된 부품이 없습니다.' }]);
      XLSX.utils.book_append_sheet(wb, ws, '기어종합');
    } else if (ctx.simTab === 'design' && ctx.selectedGear) {
      const g = ctx.selectedGear;
      const elements = getPartGearElements(g);
      elements.forEach((el, idx) => {
        const calc = calculateGearMetrics(el.gearType, el.specs);
        const specRows = [
          { 항목: '사업명', 값: g.project, 단위: '-' },
          { 항목: '모듈명', 값: g.moduleName, 단위: '-' },
          { 항목: '부품번호', 값: g.partNumber || '-', 단위: '-' },
          { 항목: '부품명', 값: g.gearName, 단위: '-' },
          { 항목: '기어 구성명', 값: el.label, 단위: '-' },
          { 항목: '인풋 / 아웃풋', 값: formatIORoleLabel(g.ioInfo) || '-', 단위: '-' },
          { 항목: '기어 종류', 값: el.gearType, 단위: '-' },
          { 항목: '모듈 (m)', 값: el.specs.module, 단위: 'mm' },
          { 항목: '잇수 (z)', 값: el.specs.teeth, 단위: 'ea' },
          { 항목: '압력각 (α)', 값: el.specs.pressureAngle, 단위: 'deg' },
          { 항목: '비틀림각 (β)', 값: el.specs.helixAngle, 단위: 'deg' },
          { 항목: '전위계수 (x)', 값: el.specs.profileShift, 단위: '-' },
          { 항목: '치폭 (b)', 값: el.specs.faceWidth, 단위: 'mm' },
          ...calc.summaryRows.map((r) => ({
            항목: `${r.label} (${r.symbol})`,
            값: r.valueMm,
            단위: r.valueIn ? `mm (${r.valueIn} in)` : 'mm / deg',
          })),
        ];
        const ws = XLSX.utils.json_to_sheet(specRows);
        ws['!cols'] = [{ wch: 34 }, { wch: 24 }, { wch: 24 }];
        const sheetName = elements.length > 1 ? `기어설계_${idx + 1}` : '기어설계';
        XLSX.utils.book_append_sheet(wb, ws, sheetName);
      });
    } else if (ctx.simTab === 'heat') {
      const rows: Array<Record<string, string | number>> = [];
      ctx.data.gears.forEach((g) => {
        g.heatEntries.forEach((h) => {
          const b = h.beforeHT === '' ? null : Number(h.beforeHT);
          const a = h.afterHT === '' ? null : Number(h.afterHT);
          const m = h.afterMachining === '' ? null : Number(h.afterMachining);
          rows.push({
            부품번호: g.partNumber || '',
            부품명: g.gearName,
            종류: g.gearType,
            오더_배치번호: h.batchNo || '',
            변경사항: h.changeNote || '',
            측정항목: h.label,
            단위: h.unit,
            열처리전: b ?? '',
            열처리후: a ?? '',
            가공후: m ?? '',
            열처리변화량: b !== null && a !== null ? Number((a - b).toFixed(4)) : '',
            가공변화량: a !== null && m !== null ? Number((m - a).toFixed(4)) : '',
            총변화량: b !== null && m !== null ? Number((m - b).toFixed(4)) : '',
          });
        });
      });
      const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 안내: '열처리 변화량 데이터가 없습니다.' }]);
      XLSX.utils.book_append_sheet(wb, ws, '열처리변화량');
    } else if (ctx.simTab === 'comp') {
      const rows: Array<Record<string, string | number>> = [];
      ctx.data.gears.forEach((g) => {
        g.compEntries.forEach((c) => {
          rows.push({
            부품번호: g.partNumber || '',
            부품명: g.gearName,
            종류: g.gearType,
            항목명: c.label,
            PIN_DIA_mm: Number(c.pinDiaMm.toFixed(4)),
            PIN_DIA_in: Number(mmToIn(c.pinDiaMm).toFixed(5)),
            이두께_mm: Number(c.toothThicknessMm.toFixed(4)),
            이두께_in: Number(mmToIn(c.toothThicknessMm).toFixed(5)),
            오버핀_mm: Number(c.mopMm.toFixed(4)),
            오버핀_in: Number(mmToIn(c.mopMm).toFixed(5)),
            메모: c.note,
          });
        });
      });
      const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 안내: '가공 보정 기록이 없습니다.' }]);
      XLSX.utils.book_append_sheet(wb, ws, '가공보정');
    } else {
      const ws = XLSX.utils.json_to_sheet([{ 메뉴: title, 상태: '추후 업데이트 예정' }]);
      XLSX.utils.book_append_sheet(wb, ws, '공구설계');
    }
  } else {
    // SET
    const rows = [
      ...ctx.data.projects.map((p) => ({ 구분: '사업', 이름: p.name, 설명: p.description || '' })),
      ...ctx.data.modules.map((m) => ({ 구분: '모듈', 이름: m.name, 설명: m.description || '' })),
      ...ctx.data.shapes.map((s) => ({ 구분: '형상', 이름: s.name, 설명: `${s.width}x${s.height} (${s.sourceMenu})` })),
    ];
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 구분: '설정', 이름: title, 설명: 'A.GEAR 설정 데이터' }]);
    XLSX.utils.book_append_sheet(wb, ws, '설정');
  }

  const safeName = title.replace(/[^a-zA-Z0-9가-힣_-]+/g, '_');
  XLSX.writeFile(wb, `A.GEAR_${safeName}_${stamp}.xlsx`);
}

async function svgElementToPngDataUrl(svgEl: SVGSVGElement): Promise<string | null> {
  try {
    const serializer = new XMLSerializer();
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const svgStr = serializer.serializeToString(clone);
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    return await new Promise((resolve) => {
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 760;
        canvas.height = 520;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/png'));
        } else {
          resolve(null);
        }
        URL.revokeObjectURL(url);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });
  } catch {
    return null;
  }
}

function normalizeHexColor(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const s = raw.trim();
  const hex6 = s.match(/^#([0-9a-f]{6})$/i);
  if (hex6) return hex6[1].toUpperCase();
  const hex3 = s.match(/^#([0-9a-f]{3})$/i);
  if (hex3) {
    const [r, g, b] = hex3[1].split('');
    return `${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const rgb = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgb) {
    const toHex = (n: string) =>
      Math.max(0, Math.min(255, Number(n) || 0))
        .toString(16)
        .padStart(2, '0');
    return `${toHex(rgb[1])}${toHex(rgb[2])}${toHex(rgb[3])}`.toUpperCase();
  }
  return undefined;
}

function getInlineStyleProp(el: Element, propName: string): string | undefined {
  const styleAttr = el.getAttribute('style') || '';
  if (!styleAttr) return undefined;
  const re = new RegExp(`(?:^|;)\\s*${propName}\\s*:\\s*([^;]+)`, 'i');
  const m = styleAttr.match(re);
  return m ? m[1].trim() : undefined;
}

function collectTextRuns(
  node: Node,
  inherited: { bold?: boolean; italic?: boolean; underline?: boolean; color?: string; fontFace?: string } = {}
): PptxGenJS.TextProps[] {
  const runs: PptxGenJS.TextProps[] = [];
  node.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const txt = (child.textContent || '').replace(/\s+/g, ' ');
      if (txt) {
        runs.push({
          text: txt,
          options: {
            bold: inherited.bold,
            italic: inherited.italic,
            underline: inherited.underline ? { style: 'sng' } : undefined,
            color: inherited.color,
            fontFace: inherited.fontFace,
          },
        });
      }
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      const el = child as Element;
      const tag = el.tagName.toLowerCase();
      if (tag === 'br') {
        runs.push({ text: '', options: { breakLine: true } });
        return;
      }
      const nextStyle = { ...inherited };
      if (tag === 'strong' || tag === 'b') nextStyle.bold = true;
      if (tag === 'em' || tag === 'i') nextStyle.italic = true;
      if (tag === 'u') nextStyle.underline = true;
      if (tag === 'code') nextStyle.fontFace = 'Consolas';
      const inlineColor = normalizeHexColor(getInlineStyleProp(el, 'color'));
      if (inlineColor) nextStyle.color = inlineColor;
      const fontWeight = getInlineStyleProp(el, 'font-weight');
      if (fontWeight && (fontWeight === 'bold' || Number(fontWeight) >= 600)) {
        nextStyle.bold = true;
      }
      runs.push(...collectTextRuns(el, nextStyle));
    }
  });
  return runs;
}

function estimateLines(text: string, widthIn: number, fontSizePt: number): number {
  const charsPerLine = Math.max(12, Math.floor((widthIn * 72) / (fontSizePt * 0.72)));
  const segs = text.split('\n');
  let lines = 0;
  for (const seg of segs) {
    lines += Math.max(1, Math.ceil(seg.length / charsPerLine));
  }
  return lines;
}

async function renderHtmlRegionToPptx(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  container: Element,
  region: { x: number; y: number; w: number; maxY: number },
  accentHex: string
): Promise<number> {
  let cursorY = region.y;

  const renderElement = async (el: Element): Promise<void> => {
    if (cursorY >= region.maxY - 0.15) return;
    const tag = el.tagName.toLowerCase();

    // Multi-column horizontal flex/grid container
    const disp = (getInlineStyleProp(el, 'display') || '').toLowerCase();
    const flexDir = (getInlineStyleProp(el, 'flex-direction') || 'row').toLowerCase();
    const childElements = Array.from(el.children);
    if (
      (disp === 'flex' || disp === 'grid') &&
      flexDir !== 'column' &&
      childElements.length >= 2 &&
      childElements.length <= 4
    ) {
      const gap = 0.22;
      const colW = (region.w - gap * (childElements.length - 1)) / childElements.length;
      let maxColEndY = cursorY;
      for (let ci = 0; ci < childElements.length; ci++) {
        const colEl = childElements[ci];
        const colX = region.x + ci * (colW + gap);
        const colBg = normalizeHexColor(
          getInlineStyleProp(colEl, 'background-color') || getInlineStyleProp(colEl, 'background')
        );
        const colBorder = normalizeHexColor(getInlineStyleProp(colEl, 'border-color')) || 'CBD5E1';
        const innerPad = colBg ? 0.14 : 0;
        const startY = cursorY;
        const endY = await renderHtmlRegionToPptx(
          pptx,
          slide,
          colEl,
          { x: colX + innerPad, y: startY + innerPad, w: colW - innerPad * 2, maxY: region.maxY },
          accentHex
        );
        const boxH = Math.max(0.5, endY - startY + innerPad);
        if (colBg) {
          // Place subtle border frame around card column
          slide.addShape(pptx.ShapeType.roundRect, {
            x: colX,
            y: startY,
            w: colW,
            h: Math.min(boxH, region.maxY - startY),
            fill: { color: colBg, transparency: 78 },
            line: { color: colBorder, pt: 0.75 },
            rectRadius: 0.08,
          });
        }
        if (startY + boxH > maxColEndY) maxColEndY = startY + boxH;
      }
      cursorY = maxColEndY + 0.14;
      return;
    }

    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4' || tag === 'h5' || tag === 'h6') {
      const txt = (el.textContent || '').trim();
      if (!txt) return;
      const fontSize = tag === 'h1' ? 20 : tag === 'h2' ? 16 : tag === 'h3' ? 14 : 12.5;
      const lines = estimateLines(txt, region.w, fontSize);
      const h = Math.min(region.maxY - cursorY, lines * (fontSize / 72) * 1.45 + 0.12);
      slide.addText(txt, {
        x: region.x,
        y: cursorY,
        w: region.w,
        h,
        fontSize,
        bold: true,
        color: normalizeHexColor(getInlineStyleProp(el, 'color')) || '0F172A',
        valign: 'top',
        margin: 0,
      });
      cursorY += h + (tag === 'h1' || tag === 'h2' ? 0.1 : 0.06);
      if (tag === 'h2' && cursorY < region.maxY - 0.1) {
        slide.addShape(pptx.ShapeType.line, {
          x: region.x,
          y: cursorY - 0.04,
          w: region.w,
          h: 0,
          line: { color: 'E2E8F0', pt: 1 },
        });
      }
      return;
    }

    if (tag === 'hr') {
      slide.addShape(pptx.ShapeType.line, {
        x: region.x,
        y: cursorY + 0.06,
        w: region.w,
        h: 0,
        line: { color: 'CBD5E1', pt: 0.75 },
      });
      cursorY += 0.16;
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      const lis = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'li');
      if (lis.length === 0) return;
      const itemsText: PptxGenJS.TextProps[] = [];
      let totalLines = 0;
      lis.forEach((li, liIdx) => {
        const clean = (li.textContent || '').replace(/\s+/g, ' ').trim();
        if (!clean) return;
        const prefix = tag === 'ol' ? `${liIdx + 1}. ` : '• ';
        totalLines += estimateLines(prefix + clean, region.w - 0.15, 11.5);
        itemsText.push({
          text: `${prefix}${clean}`,
          options: { breakLine: liIdx < lis.length - 1 },
        });
      });
      if (itemsText.length === 0) return;
      const h = Math.min(region.maxY - cursorY, totalLines * 0.25 + 0.12);
      slide.addText(itemsText, {
        x: region.x + 0.08,
        y: cursorY,
        w: region.w - 0.08,
        h,
        fontSize: 11.5,
        color: '1E293B',
        valign: 'top',
        margin: 0,
      });
      cursorY += h + 0.08;
      return;
    }

    if (tag === 'table') {
      const trNodes = Array.from(el.querySelectorAll('tr'));
      if (trNodes.length === 0) return;
      const rows: PptxGenJS.TableRow[] = trNodes.map((tr) => {
        const cells = Array.from(tr.children).filter(
          (c) => c.tagName.toLowerCase() === 'th' || c.tagName.toLowerCase() === 'td'
        );
        return cells.map((cell) => {
          const isTh = cell.tagName.toLowerCase() === 'th';
          return {
            text: (cell.textContent || '').replace(/\s+/g, ' ').trim(),
            options: {
              bold: isTh,
              fill: isTh ? { color: 'F1F5F9' } : undefined,
              color: isTh ? '0F172A' : '334155',
              valign: 'middle' as const,
            },
          };
        });
      });
      const estH = Math.min(region.maxY - cursorY, Math.max(0.5, rows.length * 0.34 + 0.12));
      slide.addTable(rows, {
        x: region.x,
        y: cursorY,
        w: region.w,
        fontSize: 10.5,
        border: { type: 'solid', color: 'CBD5E1', pt: 0.75 },
        color: '1E293B',
        margin: 0.05,
      });
      cursorY += estH + 0.14;
      return;
    }

    if (tag === 'blockquote' || tag === 'pre') {
      const txt = (el.textContent || '').trim();
      if (!txt) return;
      const isPre = tag === 'pre';
      const fontSize = isPre ? 10 : 11.5;
      const lines = estimateLines(txt, region.w - 0.3, fontSize);
      const h = Math.min(region.maxY - cursorY, Math.max(0.45, lines * 0.25 + 0.24));
      const bg =
        normalizeHexColor(
          getInlineStyleProp(el, 'background-color') || getInlineStyleProp(el, 'background')
        ) || (isPre ? '0F172A' : 'F8FAFC');
      const leftColor = isPre ? '334155' : accentHex;
      slide.addShape(pptx.ShapeType.rect, {
        x: region.x,
        y: cursorY,
        w: region.w,
        h,
        fill: { color: bg },
        line: { color: 'E2E8F0', pt: 0.5 },
      });
      slide.addShape(pptx.ShapeType.rect, {
        x: region.x,
        y: cursorY,
        w: 0.06,
        h,
        fill: { color: leftColor },
      });
      slide.addText(txt, {
        x: region.x + 0.16,
        y: cursorY + 0.08,
        w: region.w - 0.24,
        h: Math.max(0.25, h - 0.14),
        fontSize,
        fontFace: isPre ? 'Consolas' : undefined,
        color: isPre ? 'E2E8F0' : '1E293B',
        valign: 'top',
        margin: 0,
      });
      cursorY += h + 0.12;
      return;
    }

    if (tag === 'img') {
      const src = (el.getAttribute('src') || '').trim();
      if (src.startsWith('data:image/')) {
        const availH = Math.min(2.8, region.maxY - cursorY);
        if (availH >= 0.6) {
          slide.addImage({
            data: src,
            x: region.x,
            y: cursorY,
            w: Math.min(region.w, 5.2),
            h: availH,
            sizing: { type: 'contain', w: Math.min(region.w, 5.2), h: availH },
          });
          cursorY += availH + 0.14;
        }
      }
      return;
    }

    if (tag === 'svg') {
      const pngData = await svgElementToPngDataUrl(el as unknown as SVGSVGElement);
      if (pngData) {
        const availH = Math.min(2.8, region.maxY - cursorY);
        if (availH >= 0.6) {
          slide.addImage({
            data: pngData,
            x: region.x,
            y: cursorY,
            w: Math.min(region.w, 5.2),
            h: availH,
            sizing: { type: 'contain', w: Math.min(region.w, 5.2), h: availH },
          });
          cursorY += availH + 0.14;
        }
      }
      return;
    }

    // Container tags (div/section/article/figure) with nested block children
    const hasBlockChild = Array.from(el.children).some((c) =>
      [
        'div',
        'section',
        'article',
        'p',
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'h6',
        'ul',
        'ol',
        'table',
        'blockquote',
        'pre',
        'img',
        'svg',
        'figure',
        'hr',
      ].includes(c.tagName.toLowerCase())
    );
    if (hasBlockChild) {
      const bg = normalizeHexColor(
        getInlineStyleProp(el, 'background-color') || getInlineStyleProp(el, 'background')
      );
      if (bg && tag !== 'body') {
        const startY = cursorY;
        const innerEnd = await renderHtmlRegionToPptx(
          pptx,
          slide,
          el,
          { x: region.x + 0.14, y: startY + 0.1, w: region.w - 0.28, maxY: region.maxY },
          accentHex
        );
        const h = Math.max(0.45, innerEnd - startY + 0.1);
        slide.addShape(pptx.ShapeType.roundRect, {
          x: region.x,
          y: startY,
          w: region.w,
          h: Math.min(h, region.maxY - startY),
          fill: { color: bg, transparency: 78 },
          line: { color: 'CBD5E1', pt: 0.75 },
          rectRadius: 0.06,
        });
        cursorY = startY + h + 0.1;
        return;
      }
      for (const child of Array.from(el.children)) {
        await renderElement(child);
      }
      return;
    }

    // Leaf paragraph / text div
    const runs = collectTextRuns(el);
    const plain = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!plain || runs.length === 0) return;
    const bg = normalizeHexColor(
      getInlineStyleProp(el, 'background-color') || getInlineStyleProp(el, 'background')
    );
    const lines = estimateLines(plain, region.w - (bg ? 0.24 : 0), 12);
    const h = Math.min(region.maxY - cursorY, Math.max(0.32, lines * 0.26 + (bg ? 0.22 : 0.08)));
    if (bg) {
      slide.addShape(pptx.ShapeType.roundRect, {
        x: region.x,
        y: cursorY,
        w: region.w,
        h,
        fill: { color: bg },
        line: { color: 'E2E8F0', pt: 0.5 },
        rectRadius: 0.06,
      });
    }
    slide.addText(runs, {
      x: region.x + (bg ? 0.12 : 0),
      y: cursorY + (bg ? 0.08 : 0),
      w: region.w - (bg ? 0.24 : 0),
      h: Math.max(0.24, h - (bg ? 0.14 : 0)),
      fontSize: 12,
      color: normalizeHexColor(getInlineStyleProp(el, 'color')) || '334155',
      valign: 'top',
      margin: 0,
    });
    cursorY += h + 0.08;
  };

  for (const child of Array.from(container.childNodes)) {
    if (cursorY >= region.maxY - 0.15) break;
    if (child.nodeType === Node.TEXT_NODE) {
      const txt = (child.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt) {
        const lines = estimateLines(txt, region.w, 12);
        const h = Math.min(region.maxY - cursorY, Math.max(0.3, lines * 0.26 + 0.06));
        slide.addText(txt, {
          x: region.x,
          y: cursorY,
          w: region.w,
          h,
          fontSize: 12,
          color: '334155',
          valign: 'top',
          margin: 0,
        });
        cursorY += h + 0.06;
      }
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      await renderElement(child as Element);
    }
  }

  return cursorY;
}

async function addNoteHtmlSlideToPptx(
  pptx: PptxGenJS,
  item: NoteItem,
  page: NoteSlidePage,
  pageIndex: number,
  totalPages: number,
  settings: AppSettings,
  slideW: number,
  slideH: number
): Promise<void> {
  const accentHex = (settings.accentColor || '#2563eb').replace('#', '');
  const slideTheme = resolveSlideTheme(settings);
  const bgHex = slideTheme.backgroundColor.replace('#', '');
  const headerBgHex = slideTheme.headerBgColor.replace('#', '');
  const headerTextHex = slideTheme.headerTextColor.replace('#', '');
  const titleTextHex = slideTheme.isDarkBackground ? 'F8FAFC' : '0F172A';
  const dividerHex = slideTheme.isDarkBackground ? '334155' : 'E2E8F0';
  const slide = pptx.addSlide();
  slide.background = { color: bgHex };

  if (slideTheme.backgroundImageDataUrl && slideTheme.backgroundImageDataUrl.startsWith('data:image/')) {
    slide.addImage({
      data: slideTheme.backgroundImageDataUrl,
      x: 0,
      y: 0,
      w: slideW,
      h: slideH,
      transparency: Math.round((1 - slideTheme.backgroundImageOpacity) * 100),
    });
  }

  // Header bar
  let bodyTopY = 0.45;
  if (slideTheme.showHeaderBar) {
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: slideW, h: 0.68, fill: { color: headerBgHex } });
    if (slideTheme.showAccentBar) {
      slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0.68, w: slideW, h: 0.05, fill: { color: accentHex } });
    }
    slide.addText('A.GEAR', {
      x: 0.45,
      y: 0.13,
      w: 1.8,
      h: 0.42,
      fontSize: 16,
      bold: true,
      color: headerTextHex,
    });
    const headerTitle = item.groupName?.trim()
      ? `[${item.groupName.trim()}] ${item.title}`
      : item.title;
    slide.addText(headerTitle || 'A.GEAR 슬라이드', {
      x: 2.0,
      y: 0.15,
      w: slideW - 3.9,
      h: 0.4,
      fontSize: 12.5,
      bold: true,
      color: headerTextHex,
    });

    if (settings.ciLogoDataUrl && settings.showCiInHeader) {
      slide.addImage({
        data: settings.ciLogoDataUrl,
        x: slideW - 1.9,
        y: 0.1,
        w: 0.9,
        h: 0.48,
        sizing: { type: 'contain', w: 0.9, h: 0.48 },
      });
    }

    slide.addText(`${pageIndex + 1} / ${totalPages}`, {
      x: slideW - 0.95,
      y: 0.18,
      w: 0.6,
      h: 0.34,
      fontSize: 10.5,
      color: headerTextHex,
      align: 'right',
    });
    bodyTopY = 0.95;
  }

  if (page.title?.trim()) {
    const titleY = slideTheme.showHeaderBar ? 0.88 : 0.42;
    slide.addText(page.title.trim(), {
      x: 0.5,
      y: titleY,
      w: slideW - 1.0,
      h: 0.44,
      fontSize: 18,
      bold: true,
      color: titleTextHex,
    });
    slide.addShape(pptx.ShapeType.line, {
      x: 0.5,
      y: titleY + 0.46,
      w: slideW - 1.0,
      h: 0,
      line: { color: dividerHex, pt: 1 },
    });
    bodyTopY = titleY + 0.6;
  }

  const safeHtml = sanitizeSlideHtml(page.html || '');
  const hasInlineImg = /<img\b/i.test(safeHtml);
  const showFallbackImage = pageIndex === 0 && !!item.imageUrl && !hasInlineImg;

  const contentX = 0.5;
  const contentW = showFallbackImage ? (slideW - 1.3) * 0.64 : slideW - 1.0;
  const maxY = slideTheme.showFooter ? slideH - 0.55 : slideH - 0.3;

  if (safeHtml.trim() && typeof DOMParser !== 'undefined') {
    const parsedDoc = new DOMParser().parseFromString(safeHtml, 'text/html');
    await renderHtmlRegionToPptx(
      pptx,
      slide,
      parsedDoc.body,
      { x: contentX, y: bodyTopY, w: contentW, maxY },
      accentHex
    );
  } else {
    slide.addText('(내용 없음)', {
      x: contentX,
      y: bodyTopY,
      w: contentW,
      h: 0.6,
      fontSize: 13,
      color: '94A3B8',
    });
  }

  if (showFallbackImage && item.imageUrl && item.imageUrl.startsWith('data:image/')) {
    const imgX = contentX + contentW + 0.3;
    const imgW = slideW - imgX - 0.5;
    const imgH = maxY - bodyTopY;
    slide.addImage({
      data: item.imageUrl,
      x: imgX,
      y: bodyTopY,
      w: imgW,
      h: imgH,
      sizing: { type: 'contain', w: imgW, h: imgH },
    });
  }

  // Footer
  if (slideTheme.showFooter) {
    slide.addShape(pptx.ShapeType.line, {
      x: 0.45,
      y: slideH - 0.42,
      w: slideW - 0.9,
      h: 0,
      line: { color: dividerHex, pt: 0.5 },
    });
    slide.addText(slideTheme.footerText, {
      x: 0.45,
      y: slideH - 0.36,
      w: slideW * 0.5,
      h: 0.28,
      fontSize: 9,
      color: '94A3B8',
    });
    slide.addText(`Page ${pageIndex + 1} / ${totalPages}`, {
      x: slideW - 1.8,
      y: slideH - 0.36,
      w: 1.35,
      h: 0.28,
      fontSize: 9,
      color: '94A3B8',
      align: 'right',
    });
  }
}

/**
 * Exports a single BASIC NoteItem's multi-page HTML slide deck to a standalone .pptx file.
 */
export async function exportNoteItemToPpt(item: NoteItem, settings: AppSettings): Promise<void> {
  const dim = getSlideDimensions(item.slideSize);
  const pptx = new PptxGenJS();
  pptx.layout = dim.pptLayout;
  const pages = getNoteSlidePages(item);
  const stamp = getDateStamp();

  for (let i = 0; i < pages.length; i++) {
    await addNoteHtmlSlideToPptx(
      pptx,
      item,
      pages[i],
      i,
      pages.length,
      settings,
      dim.inW,
      dim.inH
    );
  }

  const safeTitle = (item.title || '기어기본').replace(/[^a-zA-Z0-9가-힣_-]+/g, '_').slice(0, 60);
  await pptx.writeFile({ fileName: `A.GEAR_${safeTitle}_${stamp}.pptx` });
}

async function exportToPpt(ctx: ExportContext): Promise<void> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  const accentHex = (ctx.data.settings.accentColor || '#2563eb').replace('#', '');
  const title = getViewTitle(ctx);
  const stamp = getDateStamp();

  const addHeader = (slide: PptxGenJS.Slide, subtitle: string) => {
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.33, h: 0.72, fill: { color: '0F172A' } });
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0.72, w: 13.33, h: 0.05, fill: { color: accentHex } });
    slide.addText('A.GEAR', { x: 0.5, y: 0.14, w: 2.2, h: 0.45, fontSize: 18, bold: true, color: 'FFFFFF' });
    slide.addText(subtitle, { x: 2.4, y: 0.16, w: 9.5, h: 0.42, fontSize: 13, color: 'CBD5E1' });
    if (ctx.data.settings.ciLogoDataUrl && ctx.data.settings.showCiInHeader) {
      slide.addImage({ data: ctx.data.settings.ciLogoDataUrl, x: 11.9, y: 0.1, w: 1.0, h: 0.5, sizing: { type: 'contain', w: 1.0, h: 0.5 } });
    }
  };

  if (ctx.activeMenu === 'BASIC' || ctx.activeMenu === 'MFG') {
    const items = ctx.activeMenu === 'BASIC' ? ctx.data.basicItems : ctx.data.mfgItems;
    if (items.length === 0) {
      const s = pptx.addSlide();
      addHeader(s, title);
      s.addText('등록된 항목이 없습니다.', { x: 0.6, y: 1.5, w: 12, h: 1, fontSize: 16, color: '64748B' });
    } else {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (Array.isArray(item.htmlPages) && item.htmlPages.length > 0) {
          for (let pi = 0; pi < item.htmlPages.length; pi++) {
            await addNoteHtmlSlideToPptx(
              pptx,
              item,
              item.htmlPages[pi],
              pi,
              item.htmlPages.length,
              ctx.data.settings,
              13.333,
              7.5
            );
          }
        } else {
          const s = pptx.addSlide();
          addHeader(s, `${title} (${i + 1}/${items.length})`);
          s.addText(item.title, { x: 0.55, y: 1.0, w: 12.2, h: 0.5, fontSize: 20, bold: true, color: '0F172A' });
          if (item.imageUrl) {
            s.addImage({ data: item.imageUrl, x: 0.55, y: 1.65, w: 4.5, h: 3.6, sizing: { type: 'contain', w: 4.5, h: 3.6 } });
            s.addText(item.content || '(내용 없음)', { x: 5.3, y: 1.65, w: 7.45, h: 5.1, fontSize: 12, color: '334155', valign: 'top' });
          } else {
            s.addText(item.content || '(내용 없음)', { x: 0.55, y: 1.65, w: 12.2, h: 5.1, fontSize: 13, color: '334155', valign: 'top' });
          }
        }
      }
    }
  } else if (ctx.activeMenu === 'SIM') {
    const s = pptx.addSlide();
    addHeader(s, title);

    if (ctx.simTab === 'design' && ctx.selectedGear) {
      const g = ctx.selectedGear;
      const calc = calculateGearMetrics(g.gearType, g.specs);
      s.addText(
        `${g.project} · ${g.moduleName} — ${g.partNumber ? `[${g.partNumber}] ` : ''}${g.gearName} (${g.gearType})`,
        {
          x: 0.5,
          y: 0.95,
          w: 12.3,
          h: 0.45,
          fontSize: 16,
          bold: true,
          color: '0F172A',
        }
      );

      const tableRows: PptxGenJS.TableRow[] = [
        [
          { text: '기호', options: { bold: true, fill: { color: 'F1F5F9' } } },
          { text: '제원 항목', options: { bold: true, fill: { color: 'F1F5F9' } } },
          { text: '값 (mm / deg)', options: { bold: true, fill: { color: 'F1F5F9' } } },
          { text: 'inch 환산', options: { bold: true, fill: { color: 'F1F5F9' } } },
        ],
        ...calc.summaryRows.map((r) => [
          { text: r.symbol },
          { text: r.label },
          { text: r.valueMm },
          { text: r.valueIn || '-' },
        ]),
      ];

      s.addTable(tableRows, {
        x: 0.5,
        y: 1.5,
        w: 6.4,
        fontSize: 10,
        border: { type: 'solid', color: 'CBD5E1', pt: 1 },
        color: '1E293B',
      });

      const svgEl = document.getElementById('gear-cad-svg') as SVGSVGElement | null;
      if (svgEl) {
        const pngData = await svgElementToPngDataUrl(svgEl);
        if (pngData) {
          s.addImage({ data: pngData, x: 7.1, y: 1.5, w: 5.7, h: 4.5, sizing: { type: 'contain', w: 5.7, h: 4.5 } });
        }
      }
    } else {
      const rows: PptxGenJS.TableRow[] = [
        [
          { text: '사업명', options: { bold: true, fill: { color: 'F1F5F9' } } },
          { text: '모듈명', options: { bold: true, fill: { color: 'F1F5F9' } } },
          { text: '부품번호', options: { bold: true, fill: { color: 'F1F5F9' } } },
          { text: '부품명', options: { bold: true, fill: { color: 'F1F5F9' } } },
          { text: '종류', options: { bold: true, fill: { color: 'F1F5F9' } } },
          { text: 'm / z / α', options: { bold: true, fill: { color: 'F1F5F9' } } },
          { text: '피치원경 (mm)', options: { bold: true, fill: { color: 'F1F5F9' } } },
        ],
        ...ctx.data.gears.map((g) => {
          const calc = calculateGearMetrics(g.gearType, g.specs);
          return [
            { text: g.project },
            { text: g.moduleName },
            { text: g.partNumber || '-' },
            { text: g.gearName },
            { text: g.gearType },
            { text: `${g.specs.module} / ${g.specs.teeth} / ${g.specs.pressureAngle}°` },
            { text: calc.pitchDiameter.toFixed(3) },
          ];
        }),
      ];
      s.addTable(rows, { x: 0.5, y: 1.1, w: 12.3, fontSize: 11, border: { type: 'solid', color: 'CBD5E1', pt: 1 } });
    }
  } else if (ctx.activeMenu === 'REF') {
    ctx.data.refItems.forEach((ref, i) => {
      const s = pptx.addSlide();
      addHeader(s, `${title} (${i + 1}/${ctx.data.refItems.length})`);
      s.addText(`${ref.code} — ${ref.title}`, { x: 0.55, y: 1.0, w: 12.2, h: 0.5, fontSize: 18, bold: true, color: '0F172A' });
      s.addText(ref.content, { x: 0.55, y: 1.65, w: 12.2, h: 5.2, fontSize: 12, color: '334155', valign: 'top' });
    });
  } else {
    const s = pptx.addSlide();
    addHeader(s, title);
    s.addText(`사업 수: ${ctx.data.projects.length}  |  모듈 수: ${ctx.data.modules.length}  |  저장된 형상 수: ${ctx.data.shapes.length}`, {
      x: 0.6,
      y: 1.3,
      w: 12,
      h: 0.6,
      fontSize: 15,
      color: '1E293B',
    });
  }

  const safeName = title.replace(/[^a-zA-Z0-9가-힣_-]+/g, '_');
  await pptx.writeFile({ fileName: `A.GEAR_${safeName}_${stamp}.pptx` });
}

function escapeHtml(raw: string | number | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function triggerHtmlDownload(htmlContent: string, fileName: string): void {
  const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Keep Blob URL alive long enough for large 4–8MB standalone HTML files on slower disks/mobile
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function serializeJsonForInlineScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export interface FullStandaloneMeta {
  snapshotId: string;
  savedAt: number;
}

function createFullStandaloneMeta(snapshotId?: string): FullStandaloneMeta {
  return {
    snapshotId:
      snapshotId || `full_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    savedAt: Date.now(),
  };
}

/**
 * Extracts the inlined CSS and JS bundle text from the current standalone HTML document.
 * Falls back cleanly to scanning <style> and inline <script> elements if custom attributes were altered.
 */
function extractStandaloneBundleAssets(): { cssText: string; jsText: string } | null {
  let cssChunks: string[] = [];
  const taggedStyles = Array.from(document.querySelectorAll('style[data-agear-bundle="true"]'));
  if (taggedStyles.length > 0) {
    cssChunks = taggedStyles.map((el) => el.textContent || '');
  } else {
    const headStyles = Array.from(document.head.querySelectorAll('style'));
    cssChunks = headStyles.map((el) => el.textContent || '');
  }

  let bundleScript: Element | null = document.getElementById('agear-bundle-script');
  if (!bundleScript) {
    const inlineScripts = Array.from(document.querySelectorAll('script')).filter((s) => {
      if (s.getAttribute('src')) return false;
      if (s.id === 'agear-embedded-workspace' || s.id === 'agear-modeling-workspace') return false;
      return (s.textContent || '').length > 5000;
    });
    inlineScripts.sort((a, b) => (b.textContent || '').length - (a.textContent || '').length);
    bundleScript = inlineScripts[0] ?? null;
  }

  if (!bundleScript || !(bundleScript.textContent || '').trim()) {
    return null;
  }

  const cssText = cssChunks.join('\n').replace(/<\/style/gi, '<\\/style');
  const jsText = (bundleScript.textContent || '').replace(/<\/script/gi, '<\\/script');
  return { cssText, jsText };
}

export function getSuggestedFullHtmlFileName(): string {
  try {
    if (window.location.protocol === 'file:') {
      const rawName = window.location.pathname.split('/').pop() || '';
      const decoded = decodeURIComponent(rawName).trim();
      if (decoded && /\.html?$/i.test(decoded)) {
        return decoded;
      }
    }
  } catch {
    // fallback to dated filename
  }
  return `A.GEAR_프로그램_${getDateStamp()}.html`;
}

export function syncEmbeddedFullWorkspaceInDom(data: AppData, meta?: FullStandaloneMeta): void {
  try {
    const resolvedMeta = meta || createFullStandaloneMeta();
    const win = window as Window & {
      __AGEAR_EMBEDDED_WORKSPACE__?: AppData;
      __AGEAR_EMBEDDED_META__?: FullStandaloneMeta;
    };
    win.__AGEAR_EMBEDDED_WORKSPACE__ = data;
    win.__AGEAR_EMBEDDED_META__ = resolvedMeta;
    const scriptEl = document.getElementById('agear-embedded-workspace');
    if (scriptEl) {
      scriptEl.textContent = `window.__AGEAR_STANDALONE__=true;window.__AGEAR_EMBEDDED_META__=${serializeJsonForInlineScript(resolvedMeta)};window.__AGEAR_EMBEDDED_WORKSPACE__=${serializeJsonForInlineScript(data)};`;
    }
  } catch {
    // ignore DOM sync errors
  }
}

export function buildSelfContainedFullAppHtml(
  data: AppData,
  meta?: FullStandaloneMeta
): { html: string; meta: FullStandaloneMeta } | null {
  const assets = extractStandaloneBundleAssets();
  if (!assets) return null;
  const resolvedMeta = meta || createFullStandaloneMeta();
  const html = `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>A.GEAR — 기어 가공 종합 엔지니어링</title>
    <style data-agear-bundle="true">
${assets.cssText}
    </style>
  </head>
  <body>
    <div id="root"></div>
    <!--AGEAR_EMBEDDED_WORKSPACE_START-->
    <script id="agear-embedded-workspace">window.__AGEAR_STANDALONE__=true;window.__AGEAR_EMBEDDED_META__=${serializeJsonForInlineScript(resolvedMeta)};window.__AGEAR_EMBEDDED_WORKSPACE__=${serializeJsonForInlineScript(data)};</script>
    <!--AGEAR_EMBEDDED_WORKSPACE_END-->
    <script id="agear-bundle-script">
${assets.jsText}
    </script>
  </body>
</html>`;
  return { html, meta: resolvedMeta };
}

function injectWorkspaceClientSide(
  baseHtml: string,
  data: AppData,
  meta?: FullStandaloneMeta
): string {
  const resolvedMeta = meta || createFullStandaloneMeta();
  const startMarker = '<!--AGEAR_EMBEDDED_WORKSPACE_START-->';
  const endMarker = '<!--AGEAR_EMBEDDED_WORKSPACE_END-->';
  const block = `${startMarker}\n<script id="agear-embedded-workspace">window.__AGEAR_STANDALONE__=true;window.__AGEAR_EMBEDDED_META__=${serializeJsonForInlineScript(resolvedMeta)};window.__AGEAR_EMBEDDED_WORKSPACE__=${serializeJsonForInlineScript(data)};</script>\n${endMarker}`;
  const startIdx = baseHtml.indexOf(startMarker);
  const endIdx = baseHtml.indexOf(endMarker);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    return baseHtml.slice(0, startIdx) + block + baseHtml.slice(endIdx + endMarker.length);
  }
  const bodyCloseIdx = baseHtml.lastIndexOf('</body>');
  if (bodyCloseIdx !== -1) {
    return baseHtml.slice(0, bodyCloseIdx) + `\n${block}\n` + baseHtml.slice(bodyCloseIdx);
  }
  return `${baseHtml}\n${block}`;
}

/**
 * Exports the entire interactive A.GEAR web application as a single self-contained .html file
 * with all current workspace data embedded inside.
 */
export async function exportStandaloneAppHtml(
  data: AppData,
  options?: {
    existingHandle?: FileSystemFileHandleLike | null;
    forceSaveAs?: boolean;
    useFilePicker?: boolean;
    suggestedFileName?: string;
    snapshotId?: string;
  }
): Promise<{
  ok: boolean;
  cancelled?: boolean;
  savedDirect?: boolean;
  fileName?: string;
  handle?: FileSystemFileHandleLike | null;
  snapshotId?: string;
  savedAt?: number;
  mode: 'standalone' | 'server' | 'report';
  message: string;
}> {
  const fileName = options?.suggestedFileName || getSuggestedFullHtmlFileName();
  const meta = createFullStandaloneMeta(options?.snapshotId);

  // 1. Offline re-export when already opened from an exported standalone .html file
  const win = window as Window & { __AGEAR_STANDALONE__?: boolean };
  if (win.__AGEAR_STANDALONE__) {
    const built = buildSelfContainedFullAppHtml(data, meta);
    if (built) {
      syncEmbeddedFullWorkspaceInDom(data, built.meta);
      const writeRes = await writeHtmlToDiskOrDownload(built.html, fileName, {
        existingHandle: options?.existingHandle,
        forceSaveAs: options?.forceSaveAs,
        useFilePicker: options?.useFilePicker ?? true,
      });
      if (writeRes.cancelled) {
        return {
          ok: false,
          cancelled: true,
          handle: writeRes.handle,
          mode: 'standalone',
          message: 'HTML 파일 저장이 취소되었습니다.',
        };
      }
      return {
        ok: true,
        savedDirect: writeRes.savedDirect,
        fileName: writeRes.fileName,
        handle: writeRes.handle,
        snapshotId: built.meta.snapshotId,
        savedAt: built.meta.savedAt,
        mode: 'standalone',
        message: writeRes.savedDirect
          ? `최신 데이터가 ${writeRes.fileName} 파일에 직접 저장되었습니다.`
          : `최신 데이터가 저장되었으며, ${writeRes.fileName} 파일로 다운로드했습니다.`,
      };
    }
  }

  // 2. Server-side programmatic single-file Vite build (/api/export/html)
  try {
    const res = await fetch('/api/export/html', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspace: data }),
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && ct.includes('text/html')) {
      const htmlText = await res.text();
      const writeRes = await writeHtmlToDiskOrDownload(htmlText, fileName, {
        existingHandle: options?.existingHandle,
        forceSaveAs: options?.forceSaveAs,
        useFilePicker: options?.useFilePicker ?? false,
      });
      if (writeRes.cancelled) {
        return {
          ok: false,
          cancelled: true,
          handle: writeRes.handle,
          mode: 'server',
          message: 'HTML 파일 저장이 취소되었습니다.',
        };
      }
      return {
        ok: true,
        savedDirect: writeRes.savedDirect,
        fileName: writeRes.fileName,
        handle: writeRes.handle,
        snapshotId: meta.snapshotId,
        savedAt: meta.savedAt,
        mode: 'server',
        message: `전체 A.GEAR 프로그램이 포함된 단일 HTML 파일(${writeRes.fileName})을 저장했습니다.`,
      };
    }
  } catch {
    // Static host without Express backend — fall through to static template check
  }

  // 3. Static host fallback: check if ./A.GEAR.html exists alongside index.html
  try {
    const staticRes = await fetch('./A.GEAR.html', { cache: 'no-cache' });
    const ct = (staticRes.headers.get('content-type') || '').toLowerCase();
    if (staticRes.ok && ct.includes('text/html')) {
      const baseHtml = await staticRes.text();
      if (baseHtml.includes('agear-bundle-script')) {
        const finalHtml = injectWorkspaceClientSide(baseHtml, data, meta);
        triggerHtmlDownload(finalHtml, fileName);
        return {
          ok: true,
          savedDirect: false,
          fileName,
          snapshotId: meta.snapshotId,
          savedAt: meta.savedAt,
          mode: 'standalone',
          message: `단일 실행형 HTML 파일(${fileName})을 다운로드했습니다.`,
        };
      }
    }
  } catch {
    // Ignore when static standalone bundle is absent
  }

  return {
    ok: false,
    mode: 'report',
    message:
      '현재 정적 호스팅 환경에서는 전체 앱 빌드를 직접 생성할 수 없어 현재 화면의 HTML 보고서로 대체 출력했습니다.',
  };
}

export interface ModelingStandalonePayload {
  snapshotId: string;
  gears: GearPart[];
  projects: AppData['projects'];
  modules: AppData['modules'];
  shapes: AppData['shapes'];
  settings: Pick<
    AppData['settings'],
    | 'accentColor'
    | 'darkMode'
    | 'ciLogoDataUrl'
    | 'ciName'
    | 'showCiInHeader'
    | 'diameterLineStyles'
    | 'pinStyleSettings'
  > & {
    requirePasswordOnEdit: boolean;
    password: string;
  };
  initialSimTab?: SimSubTab;
  initialSelectedGearId?: string;
  savedAt?: number;
}

interface FileSystemWritableFileStreamLike {
  write: (data: Blob | string) => Promise<void>;
  close: () => Promise<void>;
}

export interface FileSystemFileHandleLike {
  name: string;
  createWritable: () => Promise<FileSystemWritableFileStreamLike>;
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
}

type SaveFilePickerFn = (options?: {
  suggestedName?: string;
  types?: Array<{
    description?: string;
    accept: Record<string, string[]>;
  }>;
}) => Promise<FileSystemFileHandleLike>;

/**
 * Extracts ONLY Modeling-related data (gears, projects, modules, gear-referenced shapes,
 * and visual settings) — strips BASIC/MFG/REF documents and user password.
 * Deduplicates inline imageUrl strings when the matching shape asset is already included
 * (ModelingStandaloneApp rehydrates all images on load via rehydrateWorkspaceImages).
 */
export function buildModelingOnlyPayload(
  data: AppData,
  init?: { simTab?: SimSubTab; selectedGearId?: string; snapshotId?: string }
): ModelingStandalonePayload {
  const referencedShapeIds = new Set<string>();
  data.gears.forEach((g) => {
    if (g.productImageId) referencedShapeIds.add(g.productImageId);
    if (g.heatImageId) referencedShapeIds.add(g.heatImageId);
    (g.heatEntries || []).forEach((h) => {
      if (h.imageId) referencedShapeIds.add(h.imageId);
    });
  });

  const relevantShapes = (data.shapes || []).filter((s) => referencedShapeIds.has(s.id));
  const validShapeIds = new Set(
    relevantShapes.filter((s) => Boolean(s.id && s.dataUrl)).map((s) => s.id)
  );

  const compactGears = data.gears.map((g) => {
    const stripProductUrl = Boolean(g.productImageId && validShapeIds.has(g.productImageId) && g.productImageUrl);
    const stripHeatUrl = Boolean(g.heatImageId && validShapeIds.has(g.heatImageId) && g.heatImageUrl);
    let heatChanged = false;
    const nextHeatEntries = (g.heatEntries || []).map((h) => {
      if (h.imageId && validShapeIds.has(h.imageId) && h.imageUrl) {
        heatChanged = true;
        return { ...h, imageUrl: '' };
      }
      return h;
    });
    if (!stripProductUrl && !stripHeatUrl && !heatChanged) return g;
    return {
      ...g,
      productImageUrl: stripProductUrl ? '' : g.productImageUrl,
      heatImageUrl: stripHeatUrl ? '' : g.heatImageUrl,
      heatEntries: heatChanged ? nextHeatEntries : g.heatEntries,
    };
  });

  return {
    snapshotId:
      init?.snapshotId || `mdl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    savedAt: Date.now(),
    gears: compactGears,
    projects: data.projects,
    modules: data.modules,
    shapes: relevantShapes,
    settings: {
      accentColor: data.settings.accentColor,
      darkMode: data.settings.darkMode,
      ciLogoDataUrl: data.settings.ciLogoDataUrl,
      ciName: data.settings.ciName,
      showCiInHeader: data.settings.showCiInHeader,
      diameterLineStyles: data.settings.diameterLineStyles,
      pinStyleSettings: data.settings.pinStyleSettings,
      requirePasswordOnEdit: false,
      password: '0000',
    },
    initialSimTab: init?.simTab,
    initialSelectedGearId: init?.selectedGearId,
  };
}

function injectModelingWorkspaceClientSide(
  baseHtml: string,
  payload: ModelingStandalonePayload
): string {
  const startMarker = '<!--AGEAR_MODELING_WORKSPACE_START-->';
  const endMarker = '<!--AGEAR_MODELING_WORKSPACE_END-->';
  const scriptTag = `<script id="agear-modeling-workspace">window.__AGEAR_STANDALONE__=true;window.__AGEAR_STANDALONE_MODE__='modeling';window.__AGEAR_MODELING_WORKSPACE__=${serializeJsonForInlineScript(payload)};</script>`;
  const block = `${startMarker}\n${scriptTag}\n${endMarker}`;
  const startIdx = baseHtml.indexOf(startMarker);
  const endIdx = baseHtml.indexOf(endMarker);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    return baseHtml.slice(0, startIdx) + block + baseHtml.slice(endIdx + endMarker.length);
  }
  const closeBody = baseHtml.lastIndexOf('</body>');
  if (closeBody !== -1) {
    return baseHtml.slice(0, closeBody) + `\n${block}\n` + baseHtml.slice(closeBody);
  }
  return `${baseHtml}\n${block}`;
}

/**
 * Keeps the in-DOM <script id="agear-modeling-workspace"> and window.__AGEAR_MODELING_WORKSPACE__
 * synchronized with live edits inside a Modeling standalone HTML file.
 */
export function syncEmbeddedModelingWorkspaceInDom(payload: ModelingStandalonePayload): void {
  try {
    const win = window as Window & {
      __AGEAR_MODELING_WORKSPACE__?: ModelingStandalonePayload;
    };
    win.__AGEAR_MODELING_WORKSPACE__ = payload;
    const scriptEl = document.getElementById('agear-modeling-workspace');
    if (scriptEl) {
      scriptEl.textContent = `window.__AGEAR_STANDALONE__=true;window.__AGEAR_STANDALONE_MODE__='modeling';window.__AGEAR_MODELING_WORKSPACE__=${serializeJsonForInlineScript(payload)};`;
    }
  } catch {
    // ignore DOM sync errors
  }
}

/**
 * Rebuilds the complete self-contained Modeling standalone HTML document string
 * when running inside an already-exported Modeling standalone .html file.
 */
export function buildSelfContainedModelingHtml(
  payload: ModelingStandalonePayload
): string | null {
  const assets = extractStandaloneBundleAssets();
  if (!assets) return null;
  return `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>A.GEAR — 기어 모델링 단독 실행판</title>
    <meta
      name="description"
      content="A.GEAR 기어 모델링(설계·2D/3D·공구·열처리·보정) 오프라인 단독 실행 프로그램"
    />
    <style data-agear-bundle="true">
${assets.cssText}
    </style>
  </head>
  <body>
    <div id="root"></div>
    <!--AGEAR_MODELING_WORKSPACE_START-->
    <script id="agear-modeling-workspace">window.__AGEAR_STANDALONE__=true;window.__AGEAR_STANDALONE_MODE__='modeling';window.__AGEAR_MODELING_WORKSPACE__=${serializeJsonForInlineScript(payload)};</script>
    <!--AGEAR_MODELING_WORKSPACE_END-->
    <script id="agear-bundle-script">
${assets.jsText}
    </script>
  </body>
</html>`;
}

export function getSuggestedModelingHtmlFileName(): string {
  try {
    if (window.location.protocol === 'file:') {
      const rawName = window.location.pathname.split('/').pop() || '';
      const decoded = decodeURIComponent(rawName).trim();
      if (decoded && /\.html?$/i.test(decoded)) {
        return decoded;
      }
    }
  } catch {
    // fallback to dated filename
  }
  return `A.GEAR_모델링_${getDateStamp()}.html`;
}

/**
 * Saves an HTML string directly to disk using File System Access API when available
 * (reusing an existing FileSystemFileHandle for 1-click in-place overwrite),
 * or falls back to a standard browser download.
 */
export async function writeHtmlToDiskOrDownload(
  htmlContent: string,
  suggestedFileName: string,
  options?: {
    existingHandle?: FileSystemFileHandleLike | null;
    forceSaveAs?: boolean;
    useFilePicker?: boolean;
  }
): Promise<{
  ok: boolean;
  cancelled?: boolean;
  savedDirect: boolean;
  fileName: string;
  handle: FileSystemFileHandleLike | null;
}> {
  const htmlBlob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });

  // 1. Direct overwrite if we already hold a FileSystemFileHandle from an earlier save
  if (options?.existingHandle && !options.forceSaveAs) {
    try {
      let permitted = true;
      if (typeof options.existingHandle.queryPermission === 'function') {
        const perm = await options.existingHandle.queryPermission({ mode: 'readwrite' });
        if (perm !== 'granted') {
          if (typeof options.existingHandle.requestPermission === 'function') {
            permitted = (await options.existingHandle.requestPermission({ mode: 'readwrite' })) === 'granted';
          } else {
            permitted = false;
          }
        }
      }
      if (permitted) {
        const writable = await options.existingHandle.createWritable();
        await writable.write(htmlBlob);
        await writable.close();
        return {
          ok: true,
          savedDirect: true,
          fileName: options.existingHandle.name || suggestedFileName,
          handle: options.existingHandle,
        };
      }
    } catch {
      // Handle may have been invalidated/revoked — fall through to picker or download
    }
  }

  // 2. Native Save File Picker (Chrome / Edge desktop, works on file:// and https://)
  const picker = (window as Window & { showSaveFilePicker?: SaveFilePickerFn }).showSaveFilePicker;
  if (options?.useFilePicker && typeof picker === 'function') {
    try {
      const handle = await picker({
        suggestedName: suggestedFileName,
        types: [
          {
            description: 'A.GEAR HTML 파일',
            accept: { 'text/html': ['.html', '.htm'] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(htmlBlob);
      await writable.close();
      return {
        ok: true,
        savedDirect: true,
        fileName: handle.name || suggestedFileName,
        handle,
      };
    } catch (err) {
      const errName = (err as { name?: string } | null)?.name;
      if (errName === 'AbortError') {
        return {
          ok: false,
          cancelled: true,
          savedDirect: false,
          fileName: suggestedFileName,
          handle: options?.existingHandle ?? null,
        };
      }
      // SecurityError (e.g. file:// restriction or cross-origin iframe) or unsupported — fall back to download
    }
  }

  // 3. Universal browser download fallback
  triggerHtmlDownload(htmlContent, suggestedFileName);
  return {
    ok: true,
    savedDirect: false,
    fileName: suggestedFileName,
    handle: options?.existingHandle ?? null,
  };
}

/**
 * Exports ONLY the Modeling section (부품 종합 · 기어 설계 2D/3D · 공구 설계 · 열처리 변화량 · 가공 보정)
 * as a single self-contained offline-runnable .html file with all modeling data embedded inside.
 */
export async function exportStandaloneModelingHtml(
  data: AppData,
  init?: {
    simTab?: SimSubTab;
    selectedGearId?: string;
    existingHandle?: FileSystemFileHandleLike | null;
    forceSaveAs?: boolean;
    useFilePicker?: boolean;
    suggestedFileName?: string;
  }
): Promise<{
  ok: boolean;
  cancelled?: boolean;
  savedDirect?: boolean;
  fileName?: string;
  handle?: FileSystemFileHandleLike | null;
  snapshotId?: string;
  savedAt?: number;
  mode: 'standalone' | 'server' | 'error';
  message: string;
}> {
  const fileName = init?.suggestedFileName || getSuggestedModelingHtmlFileName();
  const payload = buildModelingOnlyPayload(data, {
    simTab: init?.simTab,
    selectedGearId: init?.selectedGearId,
  });

  // 1. Offline re-export when already opened inside a Modeling standalone .html file
  const win = window as Window & {
    __AGEAR_STANDALONE__?: boolean;
    __AGEAR_STANDALONE_MODE__?: string;
  };
  if (win.__AGEAR_STANDALONE__ && win.__AGEAR_STANDALONE_MODE__ === 'modeling') {
    const rebuilt = buildSelfContainedModelingHtml(payload);
    if (rebuilt) {
      syncEmbeddedModelingWorkspaceInDom(payload);
      const writeRes = await writeHtmlToDiskOrDownload(rebuilt, fileName, {
        existingHandle: init?.existingHandle,
        forceSaveAs: init?.forceSaveAs,
        useFilePicker: init?.useFilePicker ?? true,
      });
      if (writeRes.cancelled) {
        return {
          ok: false,
          cancelled: true,
          handle: writeRes.handle,
          mode: 'standalone',
          message: 'HTML 파일 저장이 취소되었습니다.',
        };
      }
      return {
        ok: true,
        savedDirect: writeRes.savedDirect,
        fileName: writeRes.fileName,
        handle: writeRes.handle,
        snapshotId: payload.snapshotId,
        savedAt: payload.savedAt,
        mode: 'standalone',
        message: writeRes.savedDirect
          ? `최신 모델링 데이터(${payload.gears.length}개 부품)가 ${writeRes.fileName} 파일에 직접 저장되었습니다.`
          : `최신 모델링 데이터(${payload.gears.length}개 부품)가 포함된 HTML 파일(${writeRes.fileName})을 저장했습니다.`,
      };
    }
  }

  // 2. Server-side programmatic Modeling-only single-file Vite build (/api/export/modeling-html)
  let serverErrMsg = '';
  try {
    const res = await fetch('/api/export/modeling-html', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspace: payload }),
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && ct.includes('text/html')) {
      const htmlText = await res.text();
      const writeRes = await writeHtmlToDiskOrDownload(htmlText, fileName, {
        existingHandle: init?.existingHandle,
        forceSaveAs: init?.forceSaveAs,
        useFilePicker: init?.useFilePicker ?? false,
      });
      if (writeRes.cancelled) {
        return {
          ok: false,
          cancelled: true,
          handle: writeRes.handle,
          mode: 'server',
          message: 'HTML 파일 저장이 취소되었습니다.',
        };
      }
      return {
        ok: true,
        savedDirect: writeRes.savedDirect,
        fileName: writeRes.fileName,
        handle: writeRes.handle,
        snapshotId: payload.snapshotId,
        savedAt: payload.savedAt,
        mode: 'server',
        message: `모델링 데이터(${payload.gears.length}개 부품)가 포함된 단독 실행 HTML 파일(${writeRes.fileName})을 저장했습니다. 로컬 PC에서 열어 수정 후 HTML 파일에 바로 저장할 수 있습니다.`,
      };
    }
    if (ct.includes('application/json')) {
      const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
      if (errBody?.error) serverErrMsg = errBody.error;
    }
  } catch {
    // Fall through to static template check
  }

  // 3. Static host fallback: check if ./A.GEAR_Modeling.html exists alongside index.html
  try {
    const staticRes = await fetch('./A.GEAR_Modeling.html', { cache: 'no-cache' });
    const ct = (staticRes.headers.get('content-type') || '').toLowerCase();
    if (staticRes.ok && ct.includes('text/html')) {
      const baseHtml = await staticRes.text();
      if (baseHtml.includes('agear-bundle-script')) {
        const finalHtml = injectModelingWorkspaceClientSide(baseHtml, payload);
        triggerHtmlDownload(finalHtml, fileName);
        return {
          ok: true,
          savedDirect: false,
          fileName,
          snapshotId: payload.snapshotId,
          savedAt: payload.savedAt,
          mode: 'standalone',
          message: `모델링 데이터(${payload.gears.length}개 부품)가 포함된 단독 실행 HTML 파일(${fileName})을 다운로드했습니다.`,
        };
      }
    }
  } catch {
    // Ignore when static standalone bundle is absent
  }

  // 4. Fallback when already inside a Full Standalone A.GEAR HTML file (offline)
  if (win.__AGEAR_STANDALONE__) {
    const fullRes = await exportStandaloneAppHtml(data);
    if (fullRes.ok) {
      return {
        ok: true,
        savedDirect: false,
        snapshotId: payload.snapshotId,
        savedAt: payload.savedAt,
        mode: 'standalone',
        message: fullRes.message,
      };
    }
  }

  return {
    ok: false,
    mode: 'error',
    message:
      serverErrMsg ||
      '모델링 전용 단일 HTML 번들을 생성할 수 없습니다. 로컬/서버 환경에서 다시 시도해 주세요.',
  };
}

/**
 * Exports the currently active screen (slides, gear design + SVG, heat treatment, compensation, refs)
 * into a clean, self-contained, print-ready single .html engineering report.
 */
export function exportCurrentViewToHtmlReport(ctx: ExportContext): void {
  const stamp = getDateStamp();
  const title = getViewTitle(ctx);
  const accent = ctx.data.settings.accentColor || '#2563eb';
  const slideTheme = resolveSlideTheme(ctx.data.settings);
  const ciLogo =
    ctx.data.settings.showCiInHeader && ctx.data.settings.ciLogoDataUrl
      ? `<img src="${escapeHtml(ctx.data.settings.ciLogoDataUrl)}" alt="CI" class="ci-logo" />`
      : '';

  let bodyHtml = '';

  if (ctx.activeMenu === 'BASIC' || ctx.activeMenu === 'MFG') {
    const items = ctx.activeMenu === 'BASIC' ? ctx.data.basicItems : ctx.data.mfgItems;
    if (items.length === 0) {
      bodyHtml = `<div class="empty">등록된 항목이 없습니다.</div>`;
    } else {
      bodyHtml = items
        .map((item) => {
          const pages = getNoteSlidePages(item);
          const groupTag = (item.groupName || '').trim()
            ? `<span class="meta-tag">${escapeHtml(item.groupName)}</span>`
            : '';
          const slidesHtml = pages
            .map((pg, idx) => {
              const safeSlide = sanitizeSlideHtml(pg.html || '');
              const hasImg = /<img\b/i.test(safeSlide);
              const fallbackImg =
                idx === 0 && item.imageUrl && !hasImg
                  ? `<div class="slide-side-img"><img src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(item.title)}" /></div>`
                  : '';
              return `
                <article class="slide-card" style="background:${escapeHtml(slideTheme.backgroundColor)};color:${slideTheme.isDarkBackground ? '#f8fafc' : '#0f172a'};">
                  ${
                    slideTheme.showHeaderBar
                      ? `<div class="slide-head" style="background:${escapeHtml(slideTheme.headerBgColor)};color:${escapeHtml(slideTheme.headerTextColor)};border-bottom:${slideTheme.showAccentBar ? `3px solid ${escapeHtml(accent)}` : 'none'};">
                          <div><strong>A.GEAR</strong> · ${escapeHtml(item.title)}</div>
                          <div class="mono">${idx + 1} / ${pages.length}</div>
                        </div>`
                      : ''
                  }
                  <div class="slide-body ${fallbackImg ? 'has-side' : ''}">
                    <div class="slide-main">
                      ${pg.title?.trim() ? `<h3 class="slide-sub">${escapeHtml(pg.title)}</h3>` : ''}
                      <div class="slide-rich">${safeSlide || '<p class="muted">(내용 없음)</p>'}</div>
                    </div>
                    ${fallbackImg}
                  </div>
                  ${
                    slideTheme.showFooter
                      ? `<div class="slide-foot"><span>${escapeHtml(slideTheme.footerText)}</span><span class="mono">Page ${idx + 1} / ${pages.length}</span></div>`
                      : ''
                  }
                </article>`;
            })
            .join('\n');
          return `
            <section class="group-block">
              <div class="section-title-row">
                <h2>${escapeHtml(item.title)}</h2>
                ${groupTag}
              </div>
              ${slidesHtml}
            </section>`;
        })
        .join('\n');
    }
  } else if (ctx.activeMenu === 'SIM') {
    if (ctx.simTab === 'design' && ctx.selectedGear) {
      const g = ctx.selectedGear;
      const elements = getPartGearElements(g);
      const svgEl = document.getElementById('gear-cad-svg') as SVGSVGElement | null;
      let svgMarkup = '';
      if (svgEl) {
        const clone = svgEl.cloneNode(true) as SVGSVGElement;
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        clone.removeAttribute('id');
        clone.setAttribute('style', 'width:100%;max-height:460px;height:auto;display:block;');
        svgMarkup = `<div class="diagram-box">${new XMLSerializer().serializeToString(clone)}</div>`;
      }
      const elementBlocks = elements
        .map((el) => {
          const calc = calculateGearMetrics(el.gearType, el.specs);
          const rows = calc.summaryRows
            .map(
              (r) => `
              <tr>
                <td class="mono bold">${escapeHtml(r.symbol)}</td>
                <td>${escapeHtml(r.label)}</td>
                <td class="mono right">${escapeHtml(r.valueMm)}</td>
                <td class="mono right muted">${escapeHtml(r.valueIn || '-')}</td>
              </tr>`
            )
            .join('');
          return `
            <div class="card">
              <h3>${escapeHtml(el.label)} — ${escapeHtml(el.gearType)} (m=${el.specs.module}, z=${el.specs.teeth}, α=${el.specs.pressureAngle}°)</h3>
              <table>
                <thead><tr><th>기호</th><th>제원 항목</th><th class="right">값 (mm / deg)</th><th class="right">inch 환산</th></tr></thead>
                <tbody>${rows}</tbody>
              </table>
            </div>`;
        })
        .join('\n');
      bodyHtml = `
        <div class="part-banner">
          <div><strong>${escapeHtml(g.partNumber ? `[${g.partNumber}] ` : '')}${escapeHtml(g.gearName)}</strong></div>
          <div class="muted">${escapeHtml(g.project)} · ${escapeHtml(g.moduleName)}</div>
        </div>
        ${svgMarkup}
        ${elementBlocks}`;
    } else if (ctx.simTab === 'heat') {
      const rows = ctx.data.gears
        .flatMap((g) =>
          g.heatEntries.map((h) => {
            const b = h.beforeHT === '' ? null : Number(h.beforeHT);
            const a = h.afterHT === '' ? null : Number(h.afterHT);
            const m = h.afterMachining === '' ? null : Number(h.afterMachining);
            return `
              <tr>
                <td>${escapeHtml(g.partNumber ? `[${g.partNumber}] ` : '')}${escapeHtml(g.gearName)}</td>
                <td class="mono">${escapeHtml(h.batchNo || '-')}</td>
                <td>${h.imageUrl ? `<img src="${escapeHtml(h.imageUrl)}" alt="" class="thumb" />` : ''}${escapeHtml(h.label)}</td>
                <td class="mono">${escapeHtml(h.unit)}</td>
                <td class="mono right">${b ?? '-'}</td>
                <td class="mono right">${a ?? '-'}</td>
                <td class="mono right">${m ?? '-'}</td>
                <td class="mono right bold">${b !== null && a !== null ? (a - b).toFixed(4) : '-'}</td>
                <td class="mono right bold">${b !== null && m !== null ? (m - b).toFixed(4) : '-'}</td>
              </tr>`;
          })
        )
        .join('');
      bodyHtml = rows
        ? `<div class="card"><table><thead><tr><th>부품명</th><th>오더/배치번호</th><th>측정항목</th><th>단위</th><th class="right">열처리 전</th><th class="right">열처리 후</th><th class="right">가공 후</th><th class="right">열처리 변화량</th><th class="right">총 변화량</th></tr></thead><tbody>${rows}</tbody></table></div>`
        : `<div class="empty">등록된 열처리 변화량 데이터가 없습니다.</div>`;
    } else if (ctx.simTab === 'comp') {
      const rows = ctx.data.gears
        .flatMap((g) =>
          g.compEntries.map(
            (c) => `
              <tr>
                <td>${escapeHtml(g.partNumber ? `[${g.partNumber}] ` : '')}${escapeHtml(g.gearName)}</td>
                <td>${escapeHtml(c.label)}</td>
                <td class="mono right">${c.pinDiaMm.toFixed(4)}</td>
                <td class="mono right">${c.toothThicknessMm.toFixed(4)}</td>
                <td class="mono right">${c.mopMm.toFixed(4)}</td>
                <td>${escapeHtml(c.note)}</td>
              </tr>`
          )
        )
        .join('');
      bodyHtml = rows
        ? `<div class="card"><table><thead><tr><th>부품명</th><th>항목명</th><th class="right">PIN DIA (mm)</th><th class="right">이두께 (mm)</th><th class="right">오버핀 (mm)</th><th>메모</th></tr></thead><tbody>${rows}</tbody></table></div>`
        : `<div class="empty">등록된 가공 보정 기록이 없습니다.</div>`;
    } else if (ctx.simTab === 'tool') {
      const rows = ctx.data.gears
        .flatMap((g) =>
          (g.toolDesigns || []).map(
            (td) => `
              <tr>
                <td>${escapeHtml(g.partNumber ? `[${g.partNumber}] ` : '')}${escapeHtml(g.gearName)}</td>
                <td class="mono bold">${escapeHtml(td.toolType)}</td>
                <td>${escapeHtml(td.toolName)}</td>
                <td class="mono">${escapeHtml(td.linkedGear.elementLabel)} (m=${td.linkedGear.module}, z=${td.linkedGear.teeth})</td>
                <td class="mono">${td.hobSpecs ? `${td.hobSpecs.cutType === 'roughing' ? `황삭 (STOCK ${td.hobSpecs.stockPerFlank}mm)` : '완성'} · OD ${td.hobSpecs.outerDia}mm` : '-'}</td>
                <td>${escapeHtml(td.note || '')}</td>
              </tr>`
          )
        )
        .join('');
      bodyHtml = rows
        ? `<div class="card"><table><thead><tr><th>대상 부품</th><th>방식</th><th>공구명</th><th>연동 기어</th><th>공구 제원</th><th>비고</th></tr></thead><tbody>${rows}</tbody></table></div>`
        : `<div class="empty">등록된 공구 설계 데이터가 없습니다.</div>`;
    } else {
      // summary
      const rows = ctx.data.gears
        .flatMap((g) => {
          const els = getPartGearElements(g);
          return els.map((el) => {
            const calc = calculateGearMetrics(el.gearType, el.specs);
            return `
              <tr>
                <td>${escapeHtml(g.project)}<div class="muted">${escapeHtml(g.moduleName)}</div></td>
                <td class="mono">${escapeHtml(g.partNumber || '-')}</td>
                <td class="bold">${escapeHtml(g.gearName)}<div class="muted">${escapeHtml(el.label)}</div></td>
                <td>${escapeHtml(el.gearType)}</td>
                <td class="mono right">${el.specs.module} / ${el.specs.teeth} / ${el.specs.pressureAngle}°</td>
                <td class="mono right">${calc.pitchDiameter.toFixed(3)}</td>
                <td class="mono right">${calc.tipDiameter.toFixed(3)}</td>
                <td class="mono right">${calc.overPinMeasurement.toFixed(4)}</td>
              </tr>`;
          });
        })
        .join('');
      bodyHtml = rows
        ? `<div class="card"><table><thead><tr><th>사업 / 모듈</th><th>부품번호</th><th>부품명</th><th>종류</th><th class="right">m / z / α</th><th class="right">PCD (mm)</th><th class="right">이끝원경 (mm)</th><th class="right">오버핀 (mm)</th></tr></thead><tbody>${rows}</tbody></table></div>`
        : `<div class="empty">등록된 기어 부품이 없습니다.</div>`;
    }
  } else if (ctx.activeMenu === 'REF') {
    bodyHtml = ctx.data.refItems.length
      ? ctx.data.refItems
          .map(
            (r) => `
              <article class="card">
                <div class="muted mono">${escapeHtml(r.code)} · ${escapeHtml(r.category)}</div>
                <h3>${escapeHtml(r.title)}</h3>
                <pre class="ref-pre">${escapeHtml(r.content)}</pre>
              </article>`
          )
          .join('\n')
      : `<div class="empty">등록된 참조 규격이 없습니다.</div>`;
  } else {
    bodyHtml = `
      <div class="card">
        <h3>A.GEAR 설정 요약</h3>
        <table>
          <tbody>
            <tr><th>사업 수</th><td class="mono right">${ctx.data.projects.length}</td></tr>
            <tr><th>모듈 수</th><td class="mono right">${ctx.data.modules.length}</td></tr>
            <tr><th>기어 부품 수</th><td class="mono right">${ctx.data.gears.length}</td></tr>
            <tr><th>BASIC / MFG 항목 수</th><td class="mono right">${ctx.data.basicItems.length} / ${ctx.data.mfgItems.length}</td></tr>
            <tr><th>형상 이미지 수</th><td class="mono right">${ctx.data.shapes.length}</td></tr>
          </tbody>
        </table>
      </div>`;
  }

  const reportHtml = `<!doctype html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>A.GEAR — ${escapeHtml(title)}</title>
<style>
  :root { --accent: ${escapeHtml(accent)}; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Noto Sans KR", "Segoe UI", sans-serif; background: #f8fafc; color: #0f172a; line-height: 1.55; }
  .top-header { background: #0f172a; color: #fff; border-bottom: 4px solid var(--accent); padding: 16px 24px; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .brand { font-size: 18px; font-weight: 800; letter-spacing: -0.02em; }
  .subtitle { font-size: 13px; color: #cbd5e1; margin-top: 2px; }
  .ci-logo { max-height: 36px; max-width: 140px; object-fit: contain; }
  .wrap { max-width: 1120px; margin: 24px auto; padding: 0 20px 48px; }
  .part-banner { background: #fff; border: 1px solid #e2e8f0; border-left: 4px solid var(--accent); border-radius: 10px; padding: 14px 18px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; }
  .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px; margin-bottom: 16px; overflow-x: auto; }
  .card h3 { margin: 0 0 12px; font-size: 15px; }
  .diagram-box { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th, td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; text-align: left; vertical-align: middle; }
  thead th { background: #f1f5f9; color: #475569; font-weight: 700; font-size: 11.5px; }
  .right { text-align: right; }
  .mono { font-family: ui-monospace, "JetBrains Mono", Menlo, Consolas, monospace; font-variant-numeric: tabular-nums; }
  .bold { font-weight: 700; }
  .muted { color: #64748b; font-size: 11.5px; }
  .thumb { height: 28px; width: 28px; object-fit: cover; border-radius: 4px; vertical-align: middle; margin-right: 8px; border: 1px solid #cbd5e1; }
  .empty { background: #fff; border: 1px dashed #cbd5e1; border-radius: 12px; padding: 48px 20px; text-align: center; color: #64748b; font-size: 13px; }
  .section-title-row { display: flex; align-items: center; gap: 10px; margin: 20px 0 10px; }
  .section-title-row h2 { margin: 0; font-size: 17px; }
  .meta-tag { font-size: 11px; font-weight: 600; color: #475569; background: #e2e8f0; padding: 2px 8px; border-radius: 6px; }
  .slide-card { border: 1px solid #cbd5e1; border-radius: 12px; overflow: hidden; margin-bottom: 18px; box-shadow: 0 2px 8px rgba(15,23,42,0.06); page-break-inside: avoid; }
  .slide-head { padding: 10px 18px; display: flex; justify-content: space-between; align-items: center; font-size: 13px; }
  .slide-body { padding: 20px 24px; min-height: 240px; }
  .slide-body.has-side { display: grid; grid-template-columns: 1.5fr 1fr; gap: 18px; align-items: start; }
  .slide-side-img img { max-width: 100%; border-radius: 8px; border: 1px solid #e2e8f0; }
  .slide-sub { margin: 0 0 12px; padding-bottom: 6px; border-bottom: 1px solid #e2e8f0; font-size: 16px; }
  .slide-rich img { max-width: 100%; height: auto; border-radius: 6px; }
  .slide-foot { padding: 8px 18px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; font-size: 11px; color: #64748b; }
  .ref-pre { white-space: pre-wrap; font-family: ui-monospace, "JetBrains Mono", Menlo, monospace; font-size: 12px; background: #f8fafc; padding: 12px; border-radius: 8px; border: 1px solid #e2e8f0; margin: 8px 0 0; }
  @media print { body { background: #fff; } .wrap { max-width: none; margin: 0; padding: 12px; } }
</style>
</head>
<body>
  <header class="top-header">
    <div>
      <div class="brand">A.GEAR</div>
      <div class="subtitle">${escapeHtml(title)} · 출력일 ${escapeHtml(new Date().toLocaleDateString('ko-KR'))}</div>
    </div>
    ${ciLogo}
  </header>
  <main class="wrap">
    ${bodyHtml}
  </main>
</body>
</html>`;

  const safeName = title.replace(/[^a-zA-Z0-9가-힣_-]+/g, '_');
  triggerHtmlDownload(reportHtml, `A.GEAR_${safeName}_${stamp}.html`);
}

