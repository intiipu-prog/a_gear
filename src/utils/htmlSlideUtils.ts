import DOMPurify from 'dompurify';
import { NoteItem, NoteSlidePage, NoteSlideSize } from '../types/gear';

const SAFE_URL_RE =
  /^(?:https?:\/\/|\/(?!\/)|#|data:image\/(?:png|jpeg|jpg|gif|webp);base64,[a-zA-Z0-9+/=]+$)/i;

const DANGEROUS_STYLE_RE = /(?:expression\s*\(|javascript:|vbscript:|behavior\s*:|@import|url\s*\()/i;

let hooksRegistered = false;

function ensurePurifyHooks(): void {
  if (hooksRegistered || typeof window === 'undefined') return;
  hooksRegistered = true;

  DOMPurify.addHook('uponSanitizeAttribute', (_node, data) => {
    const attr = data.attrName.toLowerCase();
    if (attr === 'href' || attr === 'src' || attr === 'xlink:href') {
      const val = (data.attrValue || '').trim();
      if (!val || !SAFE_URL_RE.test(val)) {
        data.keepAttr = false;
      }
    } else if (attr === 'style') {
      const val = data.attrValue || '';
      if (DANGEROUS_STYLE_RE.test(val)) {
        // Strip unsafe CSS declarations while keeping harmless formatting styles
        const safeDecls = val
          .split(';')
          .map((d) => d.trim())
          .filter((d) => d.length > 0 && !DANGEROUS_STYLE_RE.test(d));
        data.attrValue = safeDecls.join('; ');
        if (!data.attrValue) {
          data.keepAttr = false;
        }
      }
    }
  });

  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A' && node.hasAttribute('href')) {
      if (node.getAttribute('target')) {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer');
      }
    }
  });
}

const ALLOWED_TAGS = [
  'div',
  'section',
  'article',
  'header',
  'footer',
  'main',
  'aside',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'span',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'mark',
  'small',
  'sub',
  'sup',
  'br',
  'hr',
  'ul',
  'ol',
  'li',
  'dl',
  'dt',
  'dd',
  'table',
  'caption',
  'colgroup',
  'col',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'blockquote',
  'pre',
  'code',
  'figure',
  'figcaption',
  'img',
  'a',
  'svg',
  'g',
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'defs',
  'marker',
];

const ALLOWED_ATTR = [
  'style',
  'class',
  'id',
  'title',
  'align',
  'valign',
  'width',
  'height',
  'colspan',
  'rowspan',
  'border',
  'cellpadding',
  'cellspacing',
  'href',
  'target',
  'rel',
  'src',
  'alt',
  'viewBox',
  'xmlns',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'opacity',
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'points',
  'transform',
  'text-anchor',
  'font-size',
  'font-weight',
  'font-family',
  'marker-end',
  'marker-start',
  'markerWidth',
  'markerHeight',
  'refX',
  'refY',
  'orient',
];

const FORBID_TAGS = [
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'applet',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'option',
  'link',
  'meta',
  'base',
  'foreignObject',
  'audio',
  'video',
  'source',
];

/**
 * Sanitizes user-authored HTML for safe rendering in slide previews and print views.
 */
export function sanitizeSlideHtml(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  ensurePurifyHooks();
  const clean = DOMPurify.sanitize(raw, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    FORBID_TAGS,
    ALLOW_DATA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false,
  });
  return typeof clean === 'string' ? clean : String(clean);
}

export function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Converts legacy plain-text note content into clean paragraph HTML.
 */
export function plainTextToSlideHtml(text: string): string {
  const trimmed = (text || '').trim();
  if (!trimmed) return '';
  const paragraphs = trimmed.split(/\n{2,}/);
  return paragraphs
    .map((p) => {
      const lines = p
        .split('\n')
        .map((ln) => escapeHtmlText(ln))
        .join('<br />');
      return `<p>${lines}</p>`;
    })
    .join('\n');
}

/**
 * Extracts searchable plain text across all slide pages for Master Search & Excel export.
 */
export function extractPlainTextFromPages(pages: NoteSlidePage[]): string {
  if (!pages || pages.length === 0) return '';
  const parts: string[] = [];
  pages.forEach((page, idx) => {
    const safeHtml = sanitizeSlideHtml(page.html);
    let bodyText = '';
    if (typeof DOMParser !== 'undefined') {
      const doc = new DOMParser().parseFromString(safeHtml, 'text/html');
      bodyText = (doc.body.textContent || '')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    } else {
      bodyText = safeHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    }
    const header = page.title?.trim()
      ? `[Page ${idx + 1}: ${page.title.trim()}]`
      : pages.length > 1
      ? `[Page ${idx + 1}]`
      : '';
    const combined = [header, bodyText].filter(Boolean).join('\n');
    if (combined) parts.push(combined);
  });
  return parts.join('\n\n').slice(0, 20000);
}

/**
 * Returns the slide pages for a NoteItem, falling back gracefully to legacy plain-text content.
 */
export function getNoteSlidePages(item: NoteItem): NoteSlidePage[] {
  if (Array.isArray(item.htmlPages) && item.htmlPages.length > 0) {
    return item.htmlPages;
  }
  const initialHtml = plainTextToSlideHtml(item.content || '');
  return [
    {
      id: `${item.id}-p1`,
      title: '',
      html: initialHtml,
    },
  ];
}

export interface SlideDimensionSpec {
  size: NoteSlideSize;
  label: string;
  canvasW: number;
  canvasH: number;
  inW: number;
  inH: number;
  pptLayout: 'LAYOUT_WIDE' | 'LAYOUT_4x3';
  cssPageSize: string;
}

export function getSlideDimensions(slideSize?: NoteSlideSize): SlideDimensionSpec {
  if (slideSize === '4:3') {
    return {
      size: '4:3',
      label: '4:3 표준 (10″ × 7.5″)',
      canvasW: 800,
      canvasH: 600,
      inW: 10,
      inH: 7.5,
      pptLayout: 'LAYOUT_4x3',
      cssPageSize: '10in 7.5in',
    };
  }
  return {
    size: '16:9',
    label: '16:9 와이드 (13.33″ × 7.5″)',
    canvasW: 960,
    canvasH: 540,
    inW: 13.333,
    inH: 7.5,
    pptLayout: 'LAYOUT_WIDE',
    cssPageSize: '13.333in 7.5in',
  };
}

export interface SlideHtmlSnippet {
  id: string;
  label: string;
  description: string;
  html: string;
}

export const SLIDE_HTML_SNIPPETS: SlideHtmlSnippet[] = [
  {
    id: 'heading',
    label: '제목 + 요약',
    description: '슬라이드 섹션 제목과 설명 문단 삽입',
    html: `<h2>1. 핵심 설계 개요</h2>
<p>기어 치형 설계 및 물림률 검토를 위한 주요 기준과 설계 목표를 정리합니다.</p>`,
  },
  {
    id: 'two-col',
    label: '2단 비교',
    description: '좌우 2단 카드 레이아웃 삽입',
    html: `<div style="display:flex; gap:16px; margin-top:12px;">
  <div style="flex:1; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:14px;">
    <h3>설계 기준 (A안)</h3>
    <ul>
      <li>표준 전위계수 적용 (x = 0)</li>
      <li>물림률 εα ≥ 1.4 확보</li>
    </ul>
  </div>
  <div style="flex:1; background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; padding:14px;">
    <h3>개선 검토 (B안)</h3>
    <ul>
      <li>전위 적용으로 언더컷 방지</li>
      <li>굽힘강도 및 면압강도 밸런스 향상</li>
    </ul>
  </div>
</div>`,
  },
  {
    id: 'table',
    label: '제원표',
    description: '기어 제원 비교 표 삽입',
    html: `<table>
  <thead>
    <tr>
      <th>항목</th>
      <th>기호</th>
      <th>기준값</th>
      <th>비고</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>모듈</td>
      <td>m</td>
      <td>2.000 mm</td>
      <td>KS B 1406</td>
    </tr>
    <tr>
      <td>압력각</td>
      <td>α</td>
      <td>20°</td>
      <td>표준 인볼루트</td>
    </tr>
    <tr>
      <td>전위계수</td>
      <td>x</td>
      <td>+0.250</td>
      <td>강도 보강</td>
    </tr>
  </tbody>
</table>`,
  },
  {
    id: 'formula',
    label: '공식 박스',
    description: '핵심 수식 강조 블록 삽입',
    html: `<div style="background:#f8fafc; border:1px solid #cbd5e1; padding:12px 16px; border-radius:8px; margin:8px 0;">
  <strong>피치원경 &amp; 중심거리 공식</strong><br />
  <code>d = m × z</code> &nbsp;|&nbsp; <code>a = m × (z₁ + z₂) / 2</code>
</div>`,
  },
  {
    id: 'list',
    label: '항목 목록',
    description: '핵심 검토 항목 리스트 삽입',
    html: `<ul>
  <li><strong>언더컷 한계 잇수:</strong> 표준 20° 기준 z<sub>min</sub> = 17</li>
  <li><strong>이끝 뾰족함 방지:</strong> 이끝원 이두께 s<sub>a</sub> ≥ 0.25m 확보</li>
  <li><strong>백래시 여유:</strong> 열팽창 및 윤활유막 두께 고려</li>
</ul>`,
  },
  {
    id: 'callout',
    label: '체크 박스',
    description: '주의·체크포인트 강조 박스 삽입',
    html: `<div style="background:#fffbeb; border:1px solid #fcd34d; border-radius:8px; padding:12px 16px; margin:8px 0;">
  <strong>CHECK POINT</strong> — 도면 치수 공차와 열처리 변형 여유를 반드시 함께 검증하세요.
</div>`,
  },
];

/**
 * Resizes an image File/Blob client-side into a compact base64 data URL suitable
 * for embedding inside HTML slides, Firestore sync, and PPTX export.
 */
export function resizeImageFileToDataUrl(
  file: Blob,
  maxWidth = 860,
  maxHeight = 460
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('이미지 파일을 읽지 못했습니다.'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('이미지 데이터가 비어 있습니다.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('지원하지 않는 이미지 형식입니다.'));
      img.onload = () => {
        const ratio = Math.min(1, maxWidth / Math.max(1, img.width), maxHeight / Math.max(1, img.height));
        const targetW = Math.max(1, Math.round(img.width * ratio));
        const targetH = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('이미지 캔버스를 초기화하지 못했습니다.'));
          return;
        }
        const isPng = file.type === 'image/png';
        if (!isPng) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetW, targetH);
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        let out = isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.84);
        if (out.length > 160000) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          out = canvas.toDataURL('image/jpeg', 0.72);
        }
        resolve(out);
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
