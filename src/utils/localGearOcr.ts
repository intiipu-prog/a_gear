import { createWorker, OEM, PSM, Worker } from 'tesseract.js';
import {
  BevelGearSpecs,
  GearDesignSpecs,
  GearFineTuneSpecs,
  GearType,
} from '../types/gear';
import { inToMm, parseDegMinInput } from './gearMath';

export type ScanUnitHint = 'auto' | 'mm' | 'inch';
export type LocalOcrLangMode = 'kor+eng' | 'eng';

export interface ScanFineTuneEntry {
  value?: number;
  tolMin?: string;
  tolMax?: string;
}

export interface ScanApiResult {
  gearType?: string;
  unitDetected?: string;
  notes?: string;
  basicSpecs?: Partial<Record<keyof GearDesignSpecs | 'diametralPitch', number>>;
  fineTune?: Partial<Record<keyof GearFineTuneSpecs, ScanFineTuneEntry>>;
  bevelSpecs?: Partial<BevelGearSpecs>;
  rawExtractedLines?: Array<{ label?: string; rawValue?: string }>;
}

export interface LocalOcrProgress {
  stage: string;
  progress: number; // 0..100
}

// Keep a warm worker per language mode so repeated scans are fast
let cachedWorker: Worker | null = null;
let cachedWorkerLang: LocalOcrLangMode | null = null;
let activeProgressCb: ((p: LocalOcrProgress) => void) | null = null;

function mapTesseractStatus(status: string): string {
  switch (status) {
    case 'loading tesseract core':
      return '로컬 OCR 코어(WASM) 불러오는 중...';
    case 'initializing tesseract':
      return '로컬 OCR 엔진 초기화 중...';
    case 'loading language traineddata':
      return '언어팩 불러오는 중... (최초 1회 캐시)';
    case 'initializing api':
      return '인식 파이프라인 준비 중...';
    case 'recognizing text':
      return '도면 텍스트 인식 중...';
    default:
      return '로컬 OCR 처리 중...';
  }
}

async function getOrCreateWorker(langMode: LocalOcrLangMode): Promise<Worker> {
  if (cachedWorker && cachedWorkerLang === langMode) {
    return cachedWorker;
  }
  if (cachedWorker) {
    try {
      await cachedWorker.terminate();
    } catch {
      // ignore termination failure
    }
    cachedWorker = null;
    cachedWorkerLang = null;
  }

  const langs = langMode === 'kor+eng' ? ['kor', 'eng'] : ['eng'];
  const worker = await createWorker(langs, OEM.LSTM_ONLY, {
    workerBlobURL: true,
    cacheMethod: 'write',
    logger: (m) => {
      if (!activeProgressCb) return;
      const pct = Math.max(0, Math.min(100, Math.round((m.progress || 0) * 100)));
      activeProgressCb({
        stage: mapTesseractStatus(m.status || ''),
        progress: pct,
      });
    },
  });

  await worker.setParameters({
    tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
    preserve_interword_spaces: '1',
    user_defined_dpi: '300',
  });

  cachedWorker = worker;
  cachedWorkerLang = langMode;
  return worker;
}

/**
 * Preprocess CAD / PDF / Excel screenshots for higher OCR accuracy:
 * 1) Upscale small captures to >= 1500px (capped at 2400px) with white padding
 * 2) Auto-invert dark CAD backgrounds into black-on-white
 * 3) Contrast-stretch grayscale pixels to sharpen thin numbers & decimals
 */
async function preprocessImageForOcr(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const minTargetW = 1500;
        const maxDim = 2400;
        let scale = 1;
        if (img.width < minTargetW) {
          scale = Math.min(2.4, minTargetW / Math.max(1, img.width));
        }
        if (img.width * scale > maxDim || img.height * scale > maxDim) {
          scale = Math.min(maxDim / img.width, maxDim / img.height);
        }

        const pad = 28;
        const drawW = Math.max(1, Math.round(img.width * scale));
        const drawH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = drawW + pad * 2;
        canvas.height = drawH + pad * 2;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, pad, pad, drawW, drawH);

        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imgData.data;

        // Sample average luminance inside the drawn region to detect dark CAD themes
        let lumSum = 0;
        let lumCount = 0;
        const stride = 16;
        for (let y = pad; y < pad + drawH; y += 4) {
          for (let x = pad; x < pad + drawW; x += stride) {
            const idx = (y * canvas.width + x) * 4;
            lumSum += 0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2];
            lumCount += 1;
          }
        }
        const avgLum = lumCount > 0 ? lumSum / lumCount : 255;
        const shouldInvert = avgLum < 118;

        // Convert to grayscale + contrast stretch
        let minL = 255;
        let maxL = 0;
        const gray = new Uint8Array(canvas.width * canvas.height);
        for (let i = 0, p = 0; i < d.length; i += 4, p += 1) {
          let l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          if (shouldInvert) l = 255 - l;
          const li = Math.max(0, Math.min(255, Math.round(l)));
          gray[p] = li;
          if (li < minL) minL = li;
          if (li > maxL) maxL = li;
        }

        const range = Math.max(20, maxL - minL);
        for (let i = 0, p = 0; i < d.length; i += 4, p += 1) {
          // Mild contrast expansion preserving anti-aliased decimal dots
          const norm = (gray[p] - minL) / range;
          const boosted =
            norm > 0.82
              ? 255
              : norm < 0.28
              ? Math.round(norm * 200)
              : Math.round(Math.pow(norm, 1.15) * 255);
          const v = Math.max(0, Math.min(255, boosted));
          d[i] = v;
          d[i + 1] = v;
          d[i + 2] = v;
          d[i + 3] = 255;
        }

        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/* ============================================================================
   GEAR DRAWING OCR TEXT -> STRUCTURED ScanApiResult PARSER
   ============================================================================ */

function normalizeOcrLine(raw: string): string {
  return raw
    .replace(/[．。]/g, '.')
    .replace(/[－–—―]/g, '-')
    .replace(/[＋]/g, '+')
    .replace(/[：]/g, ':')
    .replace(/[（]/g, '(')
    .replace(/[）]/g, ')')
    .replace(/[’′`]/g, "'")
    .replace(/[”″]/g, '"')
    .replace(/[ΦφØø]/g, 'Ø')
    .replace(/\t+/g, '  ')
    .replace(/\u00a0/g, ' ')
    .trim();
}

/**
 * Fix common OCR confusions inside a candidate numeric token (e.g. "2.25O" -> "2.250").
 */
function fixNumericToken(raw: string): string {
  let s = raw.trim();
  // Replace decimal comma like "49,682" -> "49.682" when surrounded by digits and not a thousands separator
  s = s.replace(/(\d),(\d{1,4})(?!\d)/g, '$1.$2');
  // Replace O/o with 0 when adjacent to digits or decimal point
  s = s.replace(/(?<=[\d.+\-])[Oo]/g, '0').replace(/[Oo](?=[\d.])/g, '0');
  // Replace l/I with 1 when adjacent to digits or decimal point
  s = s.replace(/(?<=[\d.+\-])[lI|]/g, '1').replace(/[lI](?=\d)/g, '1');
  // Remove leading diameter/degree/unit glyphs
  s = s.replace(/^[ØΦφ]/g, '').replace(/(mm|in\.?|inch|deg|°)$/i, '').trim();
  return s;
}

interface ParsedNumAndTol {
  value?: number;
  tolMin?: string;
  tolMax?: string;
  allNumbers: number[];
  unitTag?: 'inch' | 'mm';
}

function extractNumbersAndTolerance(valueSegment: string): ParsedNumAndTol {
  const cleaned = valueSegment
    .replace(/([+-])\s+(\d)/g, '$1$2')
    .replace(/±\s+(\d)/g, '±$1')
    .trim();

  let unitTag: 'inch' | 'mm' | undefined;
  if (/\b(in\.?|inch|inches)\b|"/i.test(cleaned)) unitTag = 'inch';
  else if (/\bmm\b/i.test(cleaned)) unitTag = 'mm';

  // 1) Symmetric tolerance: "45.120 ±0.015" or "45.120 +/- 0.015"
  const symMatch = cleaned.match(
    /([+\-]?\d[\d.,Oo]*)\s*(?:±|\+\/-|\+\/\-)\s*(\d[\d.,Oo]*)/
  );
  if (symMatch) {
    const nom = Number(fixNumericToken(symMatch[1]));
    const tol = Number(fixNumericToken(symMatch[2]));
    if (Number.isFinite(nom) && Number.isFinite(tol)) {
      return {
        value: nom,
        tolMin: `-${tol}`,
        tolMax: `+${tol}`,
        allNumbers: [nom, tol],
        unitTag,
      };
    }
  }

  // 2) Bilateral signed tolerance: "45.120 +0.020/-0.010" or "45.120 +0.020 -0.010"
  const biMatch = cleaned.match(
    /([+\-]?\d[\d.,Oo]*)\s+([+\-]\d[\d.,Oo]*)\s*(?:\/|~|,|\s)\s*([+\-]\d[\d.,Oo]*)/
  );
  if (biMatch) {
    const nom = Number(fixNumericToken(biMatch[1]));
    const t1 = Number(fixNumericToken(biMatch[2]));
    const t2 = Number(fixNumericToken(biMatch[3]));
    if (Number.isFinite(nom) && Number.isFinite(t1) && Number.isFinite(t2)) {
      const lo = Math.min(t1, t2);
      const hi = Math.max(t1, t2);
      return {
        value: nom,
        tolMin: lo > 0 ? `+${lo}` : String(lo),
        tolMax: hi > 0 ? `+${hi}` : String(hi),
        allNumbers: [nom, lo, hi],
        unitTag,
      };
    }
  }

  // 3) Range format: "49.670 ~ 49.695" or "49.670 - 49.695" or "49.670 / 49.695"
  const rangeMatch = cleaned.match(
    /(\d[\d.,Oo]*)\s*(?:~|～|to|\/|\s-\s)\s*(\d[\d.,Oo]*)/i
  );
  if (rangeMatch) {
    const n1 = Number(fixNumericToken(rangeMatch[1]));
    const n2 = Number(fixNumericToken(rangeMatch[2]));
    if (Number.isFinite(n1) && Number.isFinite(n2) && n1 > 0 && n2 > 0) {
      const lo = Math.min(n1, n2);
      const hi = Math.max(n1, n2);
      const mid = Number(((lo + hi) / 2).toFixed(4));
      return {
        value: mid,
        tolMin: String(lo),
        tolMax: String(hi),
        allNumbers: [lo, hi],
        unitTag,
      };
    }
  }

  // 4) Collect all numeric tokens
  const rawTokens = cleaned.match(/[+\-]?\d[\d.,Oo]*/g) || [];
  const nums: number[] = [];
  for (const tok of rawTokens) {
    const v = Number(fixNumericToken(tok));
    if (Number.isFinite(v)) nums.push(v);
  }

  if (nums.length >= 3) {
    // Pattern: nominal  min  max (common in tables like "45.120  -0.015  +0.015" or "45.120  45.105  45.135")
    const [a, b, c] = nums;
    const isSmallTol = Math.abs(b) <= Math.max(2, Math.abs(a) * 0.15) && Math.abs(c) <= Math.max(2, Math.abs(a) * 0.15);
    const isAbsRange = b > 0 && c > 0 && Math.abs(c - b) < Math.max(3, Math.abs(a) * 0.15) && a >= Math.min(b, c) - 0.5 && a <= Math.max(b, c) + 0.5;
    if (isSmallTol || isAbsRange) {
      const lo = Math.min(b, c);
      const hi = Math.max(b, c);
      return {
        value: a,
        tolMin: isSmallTol && lo > 0 ? `+${lo}` : String(lo),
        tolMax: isSmallTol && hi > 0 ? `+${hi}` : String(hi),
        allNumbers: nums,
        unitTag,
      };
    }
  }

  if (nums.length === 2) {
    // Check if two close positive numbers represent min/max range (e.g. "49.670 49.695")
    const [a, b] = nums;
    const diff = Math.abs(b - a);
    if (a > 0 && b > 0 && diff > 0 && diff <= Math.max(0.5, Math.min(a, b) * 0.04)) {
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      return {
        value: Number(((lo + hi) / 2).toFixed(4)),
        tolMin: String(lo),
        tolMax: String(hi),
        allNumbers: nums,
        unitTag,
      };
    }
    return { value: a, allNumbers: nums, unitTag };
  }

  return {
    value: nums[0],
    allNumbers: nums,
    unitTag,
  };
}

interface FieldPattern {
  section: 'basic' | 'fineTune' | 'bevelNum' | 'bevelAngle' | 'bevelText';
  key: string;
  patterns: RegExp[];
  isLinearMm?: boolean; // eligible for inch -> mm conversion
  isAngle?: boolean;
  roundInt?: boolean;
  allowZero?: boolean;
}

const OCR_FIELD_PATTERNS: FieldPattern[] = [
  // Basic Specs
  {
    section: 'basic',
    key: 'diametralPitch',
    patterns: [/diametral\s*pitch/i, /\bd\.?\s*p\.?\b(?!\s*[\d.]+.*pin)/i, /다이어메트럴\s*피치/],
  },
  {
    section: 'basic',
    key: 'module',
    patterns: [
      /normal\s*module/i,
      /transverse\s*module/i,
      /모듈/,
      /\bmodule\b/i,
      /\bm[nt]?\b\s*(?:\(mm\))?\s*[:=]?\s*$/i,
    ],
    isLinearMm: true,
  },
  {
    section: 'basic',
    key: 'mateTeeth',
    patterns: [/상대\s*잇수/, /mate\s*teeth/i, /mating\s*(?:gear\s*)?teeth/i, /\bz2\b/i],
    roundInt: true,
  },
  {
    section: 'basic',
    key: 'teeth',
    patterns: [
      /number\s*of\s*teeth/i,
      /no\.?\s*of\s*teeth/i,
      /잇수/,
      /이수/,
      /치수(?!공차)/,
      /\bteeth\b/i,
      /\bz1?\b\s*[:=]?\s*$/i,
    ],
    roundInt: true,
  },
  {
    section: 'basic',
    key: 'pressureAngle',
    patterns: [/압력각/, /pressure\s*angle/i, /\bnormal\s*p\.?a\.?\b/i, /\balpha\b/i],
    isAngle: true,
  },
  {
    section: 'basic',
    key: 'helixAngle',
    patterns: [
      /비틀림각/,
      /헬리컬각/,
      /스파이럴각/,
      /helix\s*angle/i,
      /spiral\s*angle/i,
      /\bmean\s*spiral/i,
      /\bbeta\b/i,
    ],
    isAngle: true,
    allowZero: true,
  },
  {
    section: 'basic',
    key: 'profileShift',
    patterns: [
      /전위\s*계수/,
      /전위량?/,
      /profile\s*shift/i,
      /addendum\s*mod/i,
      /shift\s*coef/i,
    ],
    allowZero: true,
  },
  {
    section: 'basic',
    key: 'faceWidth',
    patterns: [/치폭/, /이폭/, /face\s*width/i, /tooth\s*width/i],
    isLinearMm: true,
  },
  {
    section: 'basic',
    key: 'boreDiameter',
    patterns: [/축\s*내경/, /내경/, /bore\s*dia/i, /\bbore\b/i],
    isLinearMm: true,
  },
  {
    section: 'basic',
    key: 'filletRootRadius',
    patterns: [/fillet\s*root/i, /root\s*fillet/i, /이뿌리\s*필렛/, /필렛\s*반경/, /\brf\b/i],
    isLinearMm: true,
    allowZero: true,
  },
  {
    section: 'basic',
    key: 'backlash',
    patterns: [/백래시/, /백래쉬/, /backlash/i, /\bjt\b/i],
    isLinearMm: true,
    allowZero: true,
  },
  {
    section: 'basic',
    key: 'shaftAngle',
    patterns: [/축\s*교차각/, /축각/, /shaft\s*angle/i],
    isAngle: true,
  },
  {
    section: 'basic',
    key: 'addendumCoef',
    patterns: [/이끝\s*계수/, /addendum\s*coef/i, /ha\*/i],
  },
  {
    section: 'basic',
    key: 'dedendumCoef',
    patterns: [/이뿌리\s*계수/, /dedendum\s*coef/i, /hf\*/i],
  },

  // FineTune Specs (order matters: specific patterns before generic ones)
  {
    section: 'fineTune',
    key: 'measurePinDia',
    patterns: [
      /기준\s*핀/,
      /측정\s*핀/,
      /권장\s*핀/,
      /핀\s*직경/,
      /핀\s*지름/,
      /핀경/,
      /measuring\s*(?:pin|ball|wire)/i,
      /(?:pin|ball|wire)\s*diameter/i,
      /\bdp\b/i,
      /\bdm\b/i,
    ],
    isLinearMm: true,
  },
  {
    section: 'fineTune',
    key: 'overPin',
    patterns: [
      /오버\s*핀/,
      /핀간/,
      /pin\s*dia/i,
      /over\s*(?:two\s*)?(?:pins|balls|wires|rollers)/i,
      /between\s*(?:two\s*)?(?:pins|balls|wires)/i,
      /measurement\s*over/i,
      /\bm\.?o\.?p\.?\b/i,
      /\bm\.?b\.?p\.?\b/i,
      /\bmri\b/i,
      /\bmdk\b/i,
    ],
    isLinearMm: true,
  },
  {
    section: 'fineTune',
    key: 'spanWk',
    patterns: [
      /걸치기/,
      /base\s*tangent/i,
      /span\s*(?:measurement|width|dimension)?/i,
      /\bwk\b/i,
      /\bw\s*\(/i,
    ],
    isLinearMm: true,
  },
  {
    section: 'fineTune',
    key: 'tif',
    patterns: [/\bt\.?i\.?f\.?\b/i, /true\s*involute\s*form/i, /유효\s*인볼루트/],
    isLinearMm: true,
  },
  {
    section: 'fineTune',
    key: 'sap',
    patterns: [
      /\bs\.?a\.?p\.?\b/i,
      /form\s*dia/i,
      /폼\s*경/,
      /폼\s*지름/,
      /물림\s*시작/,
      /start\s*of\s*active/i,
      /\bdff\b/i,
      /\bdfa\b/i,
    ],
    isLinearMm: true,
  },
  {
    section: 'fineTune',
    key: 'rootDia',
    patterns: [
      /치저경/,
      /이뿌리\s*경/,
      /이뿌리원/,
      /root\s*dia/i,
      /minor\s*dia/i,
      /\bdf\b/i,
    ],
    isLinearMm: true,
  },
  {
    section: 'fineTune',
    key: 'outerDia',
    patterns: [/수정경/, /mod(?:ified)?\s*dia/i],
    isLinearMm: true,
  },
  {
    section: 'fineTune',
    key: 'tipDia',
    patterns: [
      /tip\s*dia/i,
      /이끝경/,
      /이끝원/,
      /외경/,
      /outside\s*dia/i,
      /major\s*dia/i,
      /outer\s*dia/i,
      /\bda\b/i,
    ],
    isLinearMm: true,
  },
  {
    section: 'fineTune',
    key: 'gearDepth',
    patterns: [/치고/, /전치\s*높이/, /whole\s*depth/i, /tooth\s*depth/i, /total\s*depth/i],
    isLinearMm: true,
  },
  {
    section: 'fineTune',
    key: 'addendum',
    patterns: [/이끝\s*높이/, /\baddendum\b(?!\s*(?:mod|coef))/i, /\bha\b/i],
    isLinearMm: true,
  },
  {
    section: 'fineTune',
    key: 'dedendum',
    patterns: [/이뿌리\s*높이/, /\bdedendum\b(?!\s*coef)/i, /\bhf\b/i],
    isLinearMm: true,
  },
  {
    section: 'fineTune',
    key: 'toothThickness',
    patterns: [
      /이두께/,
      /치두께/,
      /이홈폭/,
      /tooth\s*thickness/i,
      /circular\s*thickness/i,
      /space\s*width/i,
    ],
    isLinearMm: true,
  },
  {
    section: 'fineTune',
    key: 'profileCrown',
    patterns: [/프로파일\s*크라운/, /profile\s*crown/i],
    isLinearMm: true,
    allowZero: true,
  },
  {
    section: 'fineTune',
    key: 'leadCrown',
    patterns: [/리드\s*크라운/, /lead\s*crown/i, /crowning/i],
    isLinearMm: true,
    allowZero: true,
  },
  {
    section: 'fineTune',
    key: 'ca',
    patterns: [/치형\s*수정/, /profile\s*relief/i, /\bca\b/i],
    isLinearMm: true,
    allowZero: true,
  },
  {
    section: 'fineTune',
    key: 'cb',
    patterns: [/치선\s*수정/, /lead\s*relief/i, /\bcb\b/i],
    isLinearMm: true,
    allowZero: true,
  },

  // Bevel Specific
  {
    section: 'bevelText',
    key: 'handOfSpiral',
    patterns: [/hand\s*of\s*spiral/i, /스파이럴\s*방향/, /spiral\s*hand/i],
  },
  {
    section: 'bevelAngle',
    key: 'pitchAngleDeg',
    patterns: [/pitch\s*angle/i, /피치\s*원추각/, /피치각/],
    isAngle: true,
  },
  {
    section: 'bevelAngle',
    key: 'rootAngleDeg',
    patterns: [/root\s*angle/i, /이뿌리\s*원추각/, /치저각/],
    isAngle: true,
  },
  {
    section: 'bevelAngle',
    key: 'faceAngleDeg',
    patterns: [/face\s*angle/i, /이끝\s*원추각/],
    isAngle: true,
  },
  {
    section: 'bevelNum',
    key: 'outerConeDistance',
    patterns: [/outer\s*cone\s*dist/i, /외측\s*원추\s*거리/, /원추\s*거리/],
    isLinearMm: true,
  },
  {
    section: 'bevelNum',
    key: 'normalChordalThickness',
    patterns: [/chordal\s*thickness/i, /현치\s*두께/],
    isLinearMm: true,
  },
  {
    section: 'bevelNum',
    key: 'cutterRadius',
    patterns: [/cutter\s*(?:and\s*grinding\s*wheel\s*)?radius/i, /커터\s*반경/],
    isLinearMm: true,
  },
  {
    section: 'bevelNum',
    key: 'minWheelEdgeRadius',
    patterns: [/minimum\s*(?:grinding\s*)?wheel\s*edge/i, /edge\s*radius/i],
    isLinearMm: true,
  },
];

function splitLabelAndValue(line: string): { label: string; valuePart: string } {
  // 1) Explicit separator ":" or "="
  const sepMatch = line.match(/^([^:=]{2,55}?)\s*[:=]\s*(.+)$/);
  if (sepMatch) {
    return { label: sepMatch[1].trim(), valuePart: sepMatch[2].trim() };
  }
  // 2) Pipe separator "|"
  const pipeParts = line.split('|').map((p) => p.trim()).filter(Boolean);
  if (pipeParts.length === 2) {
    return { label: pipeParts[0], valuePart: pipeParts[1] };
  }
  // 3) Label followed by 2+ spaces and a number/value
  const gapMatch = line.match(/^([^\d]{2,50}?)\s{2,}(.+)$/);
  if (gapMatch) {
    return { label: gapMatch[1].trim(), valuePart: gapMatch[2].trim() };
  }
  // 4) First numeric / tolerance occurrence
  const numStart = line.search(/(?:±|[+\-]?\d+(?:\.\d+)?|Ø\d)/);
  if (numStart > 1) {
    return {
      label: line.slice(0, numStart).trim(),
      valuePart: line.slice(numStart).trim(),
    };
  }
  return { label: line, valuePart: '' };
}

export function parseOcrTextToScanResult(
  rawText: string,
  unitHint: ScanUnitHint,
  currentGearType: GearType
): ScanApiResult {
  const rawSplit = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map(normalizeOcrLine)
    .filter((l) => l.length >= 2);

  // Split 2-column lines separated by "|" or wide gaps into individual key-value segments
  const expandedLines: string[] = [];
  for (const line of rawSplit) {
    const pipeSegments = line.split(/\s*\|\s*/).filter(Boolean);
    if (pipeSegments.length >= 3) {
      // e.g. "| Module | 2.25 | Teeth | 21 |" -> pair up
      for (let i = 0; i < pipeSegments.length; i += 2) {
        const k = pipeSegments[i];
        const v = pipeSegments[i + 1] || '';
        expandedLines.push(v ? `${k}: ${v}` : k);
      }
      continue;
    }
    expandedLines.push(line);
  }

  const fullTextLower = expandedLines.join('\n').toLowerCase();

  // Detect gear type from keywords
  let detectedGearType: GearType | undefined;
  if (/bevel|베벨/.test(fullTextLower)) {
    detectedGearType = '베벨기어';
  } else if (/internal\s*spline|내접\s*스플라인|스플라인\s*\(\s*in\s*\)/.test(fullTextLower)) {
    detectedGearType = '스플라인(IN)';
  } else if (/spline|스플라인/.test(fullTextLower)) {
    detectedGearType = currentGearType === '스플라인(IN)' ? '스플라인(IN)' : '스플라인(EX)';
  } else if (/involute|helical|spur|인볼루트|헬리컬|평기어/.test(fullTextLower)) {
    detectedGearType = '인볼루트';
  }

  // Detect unit (mm vs inch)
  const hasInchCue =
    /\b(inch|inches|in\.|diametral\s*pitch|d\.p\.)\b/i.test(fullTextLower) &&
    !/\bmm\b|모듈/i.test(fullTextLower);
  const convertInchToMm = unitHint === 'inch' || (unitHint === 'auto' && hasInchCue);
  const unitDetected =
    unitHint === 'inch'
      ? 'inch → mm (수동 변환)'
      : unitHint === 'mm'
      ? 'mm'
      : hasInchCue
      ? 'inch → mm (자동 감지)'
      : 'mm';

  const basicSpecs: Partial<Record<keyof GearDesignSpecs | 'diametralPitch', number>> = {};
  const fineTune: Partial<Record<keyof GearFineTuneSpecs, ScanFineTuneEntry>> = {};
  const bevelSpecs: Partial<BevelGearSpecs> = {};
  const rawExtractedLines: Array<{ label: string; rawValue: string }> = [];

  for (const line of expandedLines) {
    const { label, valuePart } = splitLabelAndValue(line);
    rawExtractedLines.push({
      label: label || line,
      rawValue: valuePart || '-',
    });

    if (!label) continue;

    // Match against ordered patterns
    let matched: FieldPattern | null = null;
    for (const fp of OCR_FIELD_PATTERNS) {
      if (fp.patterns.some((re) => re.test(label) || (!valuePart && re.test(line)))) {
        matched = fp;
        break;
      }
    }
    if (!matched) continue;

    const valSource = valuePart || line;

    // Bevel hand of spiral
    if (matched.section === 'bevelText' && matched.key === 'handOfSpiral') {
      if (/left|\blh\b|좌/i.test(valSource)) {
        bevelSpecs.handOfSpiral = 'LH';
      } else if (/right|\brh\b|우/i.test(valSource)) {
        bevelSpecs.handOfSpiral = 'RH';
      }
      continue;
    }

    // Angle fields (supports 35°15' or decimal)
    if (matched.isAngle) {
      const dms = parseDegMinInput(valSource);
      const parsed = extractNumbersAndTolerance(valSource);
      const angleVal = dms !== null ? dms : parsed.value;
      if (angleVal !== undefined && Number.isFinite(angleVal)) {
        if (matched.section === 'basic') {
          const bKey = matched.key as keyof GearDesignSpecs;
          if (basicSpecs[bKey] === undefined) {
            basicSpecs[bKey] = Number(angleVal.toFixed(4));
          }
        } else if (matched.section === 'bevelAngle') {
          const aKey = matched.key as 'pitchAngleDeg' | 'rootAngleDeg' | 'faceAngleDeg';
          if (bevelSpecs[aKey] === undefined) {
            bevelSpecs[aKey] = Number(angleVal.toFixed(4));
          }
        }
      }
      continue;
    }

    const parsed = extractNumbersAndTolerance(valSource);
    if (parsed.value === undefined || !Number.isFinite(parsed.value)) continue;

    const shouldConvert = Boolean(
      matched.isLinearMm && (convertInchToMm || parsed.unitTag === 'inch')
    );
    const convertVal = (v: number) => (shouldConvert ? Number(inToMm(v).toFixed(4)) : v);
    const convertTolStr = (t?: string) => {
      if (!t) return undefined;
      if (!shouldConvert) return t;
      const n = Number(t);
      if (!Number.isFinite(n)) return t;
      const c = Number(inToMm(n).toFixed(4));
      return t.startsWith('+') && c > 0 ? `+${c}` : String(c);
    };

    if (matched.section === 'basic') {
      const bKey = matched.key as keyof GearDesignSpecs | 'diametralPitch';
      if (basicSpecs[bKey] === undefined) {
        let v = parsed.value;
        if (matched.roundInt) v = Math.round(v);
        else if (bKey !== 'diametralPitch') v = convertVal(v);
        if (matched.allowZero ? v >= 0 || bKey === 'profileShift' : v > 0) {
          basicSpecs[bKey] = v;
        }
      }
      continue;
    }

    if (matched.section === 'fineTune') {
      const ftKey = matched.key as keyof GearFineTuneSpecs;
      if (!fineTune[ftKey]) {
        const v = convertVal(parsed.value);
        if (matched.allowZero ? v >= 0 : v > 0) {
          fineTune[ftKey] = {
            value: v,
            ...(parsed.tolMin ? { tolMin: convertTolStr(parsed.tolMin) } : {}),
            ...(parsed.tolMax ? { tolMax: convertTolStr(parsed.tolMax) } : {}),
          };
        }
      }
      continue;
    }

    if (matched.section === 'bevelNum') {
      const bnKey = matched.key as
        | 'outerConeDistance'
        | 'normalChordalThickness'
        | 'cutterRadius'
        | 'minWheelEdgeRadius';
      if (bevelSpecs[bnKey] === undefined && parsed.value > 0) {
        bevelSpecs[bnKey] = convertVal(parsed.value);
        if (bnKey === 'cutterRadius') bevelSpecs.cutterRadiusUnit = 'mm';
        if (bnKey === 'minWheelEdgeRadius') bevelSpecs.minWheelEdgeRadiusUnit = 'mm';
      }
    }
  }

  // Derive module from Diametral Pitch if module wasn't explicitly found
  if (
    basicSpecs.module === undefined &&
    typeof basicSpecs.diametralPitch === 'number' &&
    basicSpecs.diametralPitch > 0
  ) {
    basicSpecs.module = Number((25.4 / basicSpecs.diametralPitch).toFixed(5));
  }

  const matchedCount =
    Object.keys(basicSpecs).length +
    Object.keys(fineTune).length +
    Object.keys(bevelSpecs).length +
    (detectedGearType ? 1 : 0);

  const notes =
    matchedCount > 0
      ? `브라우저 로컬 OCR(Tesseract WASM)로 ${rawExtractedLines.length}줄을 추출하고 ${matchedCount}개 기어 항목을 자동 매핑했습니다. 우측 표에서 수치를 확인·수정 후 적용하세요.`
      : `로컬 OCR로 텍스트 ${rawExtractedLines.length}줄을 읽었으나 기어 제원 항목명과 자동 매칭되지 않았습니다. '원본 텍스트'를 확인하거나 제원표 영역만 크게 캡처해 다시 시도해 주세요.`;

  return {
    gearType: detectedGearType,
    unitDetected,
    notes,
    basicSpecs,
    fineTune,
    bevelSpecs: Object.keys(bevelSpecs).length > 0 ? bevelSpecs : undefined,
    rawExtractedLines,
  };
}

/**
 * Run 100% browser-local OCR (no server API required) and map extracted lines to ScanApiResult.
 */
export async function runLocalGearOcr(
  dataUrl: string,
  unitHint: ScanUnitHint,
  currentGearType: GearType,
  langMode: LocalOcrLangMode = 'kor+eng',
  onProgress?: (p: LocalOcrProgress) => void
): Promise<ScanApiResult> {
  activeProgressCb = onProgress || null;
  try {
    onProgress?.({ stage: '이미지 전처리(해상도·대비 보정) 중...', progress: 12 });
    const processedUrl = await preprocessImageForOcr(dataUrl);

    onProgress?.({ stage: '로컬 OCR 엔진 준비 중...', progress: 22 });
    const worker = await getOrCreateWorker(langMode);

    onProgress?.({ stage: '도면 텍스트 인식 중...', progress: 35 });
    const { data } = await worker.recognize(processedUrl);

    onProgress?.({ stage: '기어 제원 항목 자동 매핑 중...', progress: 96 });
    const result = parseOcrTextToScanResult(data.text || '', unitHint, currentGearType);

    onProgress?.({ stage: '분석 완료', progress: 100 });
    return result;
  } finally {
    activeProgressCb = null;
  }
}
