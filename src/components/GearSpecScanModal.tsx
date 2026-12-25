import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ClipboardPaste,
  Cloud,
  Cpu,
  Eye,
  ImagePlus,
  Loader2,
  RefreshCw,
  ScanLine,
  Trash2,
  X,
} from 'lucide-react';
import {
  BevelGearSpecs,
  GearDesignSpecs,
  GearFineTuneSpecs,
  GearFineTuneTolerances,
  GearType,
} from '../types/gear';
import { formatDegMin, parseDegMinInput } from '../utils/gearMath';
import { ParsedGearImport, ParsedMatchedItem } from '../utils/gearSpecImport';
import { evaluateMathExpression } from '../utils/mathEval';
import {
  LocalOcrLangMode,
  LocalOcrProgress,
  runLocalGearOcr,
  ScanApiResult,
  ScanUnitHint,
} from '../utils/localGearOcr';

interface GearSpecScanModalProps {
  isOpen: boolean;
  gearName: string;
  gearType: GearType;
  onClose: () => void;
  onApply: (parsed: ParsedGearImport) => void;
}

type UnitHint = ScanUnitHint;
type OcrEngineMode = 'local' | 'server';

interface EditableScanRow {
  id: string;
  enabled: boolean;
  kind: 'gearType' | 'spec' | 'fineTune' | 'bevelText' | 'bevelNum' | 'bevelAngle';
  key: string;
  section: ParsedMatchedItem['section'];
  label: string;
  valueStr: string;
  tolMin: string;
  tolMax: string;
  allowZero?: boolean;
  roundInt?: boolean;
  unitMeta?: 'inch' | 'mm';
}

const VALID_GEAR_TYPES: GearType[] = ['인볼루트', '스플라인(EX)', '스플라인(IN)', '베벨기어'];

const BASIC_FIELD_META: Array<{
  key: keyof GearDesignSpecs;
  label: string;
  roundInt?: boolean;
  decimals?: number;
}> = [
  { key: 'module', label: '모듈 (m)', decimals: 5 },
  { key: 'teeth', label: '잇수 (z)', roundInt: true },
  { key: 'pressureAngle', label: '압력각 (α)', decimals: 3 },
  { key: 'helixAngle', label: '비틀림각 (β)', decimals: 3 },
  { key: 'profileShift', label: '전위계수 (x)', decimals: 4 },
  { key: 'faceWidth', label: '치폭 (b)', decimals: 3 },
  { key: 'boreDiameter', label: '축내경 / 외경', decimals: 3 },
  { key: 'filletRootRadius', label: 'Fillet Root (rf)', decimals: 3 },
  { key: 'backlash', label: '백래시 (jt)', decimals: 4 },
  { key: 'addendumCoef', label: '이끝계수 (ha*)', decimals: 3 },
  { key: 'dedendumCoef', label: '이뿌리계수 (hf*)', decimals: 3 },
  { key: 'mateTeeth', label: '상대 잇수 (z₂)', roundInt: true },
  { key: 'shaftAngle', label: 'Shaft Angle (축교차각 Σ)', decimals: 2 },
];

const FINE_TUNE_FIELD_META: Array<{
  key: keyof GearFineTuneSpecs;
  label: string;
  section: ParsedMatchedItem['section'];
  decimals: number;
  allowZero?: boolean;
}> = [
  { key: 'rootDia', label: '치저경 (df)', section: '치형 세부', decimals: 3 },
  { key: 'tif', label: 'TIF', section: '치형 세부', decimals: 3 },
  { key: 'sap', label: 'SAP (Form dia)', section: '치형 세부', decimals: 3 },
  { key: 'outerDia', label: '수정경', section: '치형 세부', decimals: 3 },
  { key: 'tipDia', label: 'TIP Dia (da)', section: '치형 세부', decimals: 3 },
  { key: 'ca', label: 'Ca (치형수정)', section: '치형 세부', decimals: 3, allowZero: true },
  { key: 'cb', label: 'Cb (치선수정)', section: '치형 세부', decimals: 3, allowZero: true },
  { key: 'profileCrown', label: '프로파일 크라운 (Cα)', section: '치형 세부', decimals: 3, allowZero: true },
  { key: 'leadCrown', label: '리드 크라운 (Cβ)', section: '치형 세부', decimals: 3, allowZero: true },
  { key: 'overPin', label: 'Pin dia (M)', section: '치형 세부', decimals: 4 },
  { key: 'spanWk', label: '걸치기 (Wk)', section: '치형 세부', decimals: 4 },
  { key: 'gearDepth', label: '치고 (h)', section: '전위량 상세', decimals: 3 },
  { key: 'addendum', label: 'Addendum (ha)', section: '전위량 상세', decimals: 3 },
  { key: 'dedendum', label: 'Dedendum (hf)', section: '전위량 상세', decimals: 3 },
  { key: 'toothThickness', label: '이두께 (s/e)', section: '전위량 상세', decimals: 4 },
  { key: 'measurePinDia', label: '기준핀 (dp)', section: '두께 측정', decimals: 3 },
];

function formatNumClean(val: number, maxDecimals = 4): string {
  return String(Number(val.toFixed(maxDecimals)));
}

async function normalizeImageFile(file: Blob): Promise<{ dataUrl: string; mimeType: string }> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('이미지를 읽을 수 없습니다.'));
    reader.readAsDataURL(file);
  });

  // Resize only if image is very large (> 2200px) so OCR stays crisp & fast
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 2200;
      if (img.width <= maxDim && img.height <= maxDim) {
        const detectedMime =
          file.type && ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)
            ? file.type
            : 'image/png';
        resolve({ dataUrl: rawDataUrl, mimeType: detectedMime });
        return;
      }
      const scale = Math.min(maxDim / img.width, maxDim / img.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ dataUrl: rawDataUrl, mimeType: 'image/png' });
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const resized = canvas.toDataURL('image/png');
      resolve({ dataUrl: resized, mimeType: 'image/png' });
    };
    img.onerror = () => resolve({ dataUrl: rawDataUrl, mimeType: 'image/png' });
    img.src = rawDataUrl;
  });
}

function buildRowsFromScanResult(result: ScanApiResult): EditableScanRow[] {
  const rows: EditableScanRow[] = [];

  if (result.gearType && VALID_GEAR_TYPES.includes(result.gearType as GearType)) {
    rows.push({
      id: 'gearType',
      enabled: true,
      kind: 'gearType',
      key: 'gearType',
      section: '기어종류',
      label: '기어종류',
      valueStr: result.gearType,
      tolMin: '',
      tolMax: '',
    });
  }

  const basic = result.basicSpecs || {};
  // If only diametralPitch came back without module, derive module automatically
  const effectiveModule =
    typeof basic.module === 'number' && Number.isFinite(basic.module) && basic.module > 0
      ? basic.module
      : typeof basic.diametralPitch === 'number' &&
        Number.isFinite(basic.diametralPitch) &&
        basic.diametralPitch > 0
      ? Number((25.4 / basic.diametralPitch).toFixed(5))
      : undefined;

  for (const meta of BASIC_FIELD_META) {
    const rawVal = meta.key === 'module' ? effectiveModule : basic[meta.key];
    if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) continue;
    if (meta.key === 'module' && rawVal <= 0) continue;
    if (meta.key === 'teeth' && rawVal < 4) continue;
    rows.push({
      id: `spec:${meta.key}`,
      enabled: true,
      kind: 'spec',
      key: meta.key,
      section: '기본 정보',
      label: meta.label,
      valueStr: meta.roundInt ? String(Math.round(rawVal)) : formatNumClean(rawVal, meta.decimals ?? 4),
      tolMin: '',
      tolMax: '',
      roundInt: meta.roundInt,
    });
  }

  const ft = result.fineTune || {};
  for (const meta of FINE_TUNE_FIELD_META) {
    const entry = ft[meta.key];
    if (!entry) continue;
    const hasVal =
      typeof entry.value === 'number' &&
      Number.isFinite(entry.value) &&
      (meta.allowZero ? entry.value >= 0 : entry.value > 0);
    const tMin = typeof entry.tolMin === 'string' ? entry.tolMin.trim() : '';
    const tMax = typeof entry.tolMax === 'string' ? entry.tolMax.trim() : '';
    if (!hasVal && !tMin && !tMax) continue;

    rows.push({
      id: `ft:${meta.key}`,
      enabled: true,
      kind: 'fineTune',
      key: meta.key,
      section: meta.section,
      label: meta.label,
      valueStr: hasVal && entry.value !== undefined ? formatNumClean(entry.value, meta.decimals) : '',
      tolMin: tMin,
      tolMax: tMax,
      allowZero: meta.allowZero,
    });
  }

  const bs = result.bevelSpecs;
  if (bs && typeof bs === 'object') {
    const pushBevelText = (key: keyof BevelGearSpecs, label: string, section: ParsedMatchedItem['section'], val?: string) => {
      if (typeof val === 'string' && val.trim()) {
        rows.push({
          id: `bs:${key}`,
          enabled: true,
          kind: 'bevelText',
          key,
          section,
          label,
          valueStr: val.trim(),
          tolMin: '',
          tolMax: '',
        });
      }
    };
    const pushBevelAngle = (key: keyof BevelGearSpecs, label: string, val?: number) => {
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        rows.push({
          id: `bs:${key}`,
          enabled: true,
          kind: 'bevelAngle',
          key,
          section: '베벨 원추·치수',
          label,
          valueStr: formatDegMin(val),
          tolMin: '',
          tolMax: '',
        });
      }
    };
    const pushBevelNum = (
      key: keyof BevelGearSpecs,
      label: string,
      section: ParsedMatchedItem['section'],
      val?: number,
      decimals = 3,
      unitMeta?: 'inch' | 'mm'
    ) => {
      if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        rows.push({
          id: `bs:${key}`,
          enabled: true,
          kind: 'bevelNum',
          key,
          section,
          label: unitMeta ? `${label} (${unitMeta})` : label,
          valueStr: formatNumClean(val, decimals),
          tolMin: '',
          tolMax: '',
          allowZero: true,
          unitMeta,
        });
      }
    };

    pushBevelText('summaryNo', 'SUMMARY N', '기본 정보', bs.summaryNo);
    pushBevelText('handOfSpiral', '비틀림 방향 (RH/LH)', '기본 정보', bs.handOfSpiral);
    pushBevelText('faceWidthTol', '치폭 공차', '기본 정보', bs.faceWidthTol);
    pushBevelAngle('pitchAngleDeg', '피치 원추각 (βx)', bs.pitchAngleDeg);
    pushBevelAngle('rootAngleDeg', '이뿌리 원추각 (γx)', bs.rootAngleDeg);
    pushBevelAngle('faceAngleDeg', '블랭크 끝각 (αx)', bs.faceAngleDeg);
    pushBevelNum('outsideDiameter', '외경 (Nx Ref.)', '베벨 원추·치수', bs.outsideDiameter, 3);
    pushBevelNum('outerConeDistance', '외부 원추거리 (Px)', '베벨 원추·치수', bs.outerConeDistance, 3);
    pushBevelNum('backlashMin', '법선 백래시 (Min)', '베벨 가공·공차', bs.backlashMin, 3);
    pushBevelNum('backlashMax', '법선 백래시 (Max)', '베벨 가공·공차', bs.backlashMax, 3);
    pushBevelNum('normalChordalThickness', '평균치폭 현치두께', '베벨 가공·공차', bs.normalChordalThickness, 3);
    pushBevelNum(
      'cutterRadius',
      '커터/숫돌 반경',
      '베벨 가공·공차',
      bs.cutterRadius,
      3,
      bs.cutterRadiusUnit === 'mm' ? 'mm' : 'inch'
    );
    pushBevelNum(
      'minWheelEdgeRadius',
      '최소 숫돌 에지 반경',
      '베벨 가공·공차',
      bs.minWheelEdgeRadius,
      3,
      bs.minWheelEdgeRadiusUnit === 'mm' ? 'mm' : 'inch'
    );
    pushBevelText('datumRef', '기준 데이텀 (Datums)', '베벨 가공·공차', bs.datumRef);
    pushBevelNum('maxAdjacentSpacingError', '인접 피치 오차 (fpt)', '베벨 가공·공차', bs.maxAdjacentSpacingError, 4);
    pushBevelNum('maxOperatingSpacingError', '운전 피치 오차 (Fp)', '베벨 가공·공차', bs.maxOperatingSpacingError, 4);
    pushBevelText('toothFlanksFormTol', '치면 형상 공차', '베벨 가공·공차', bs.toothFlanksFormTol);
    pushBevelNum('maxProfileErrorAdjacent', '인접 프로파일 오차', '베벨 가공·공차', bs.maxProfileErrorAdjacent, 4);
  }

  return rows;
}

export const GearSpecScanModal: React.FC<GearSpecScanModalProps> = ({
  isOpen,
  gearName,
  gearType,
  onClose,
  onApply,
}) => {
  const isFileProtocol = typeof window !== 'undefined' && window.location.protocol === 'file:';
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/png');
  const [unitHint, setUnitHint] = useState<UnitHint>('auto');
  const [ocrEngine, setOcrEngine] = useState<OcrEngineMode>('local');
  const [ocrLang, setOcrLang] = useState<LocalOcrLangMode>('kor+eng');
  const [ocrProgress, setOcrProgress] = useState<LocalOcrProgress | null>(null);
  const [scanning, setScanning] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [scanNotes, setScanNotes] = useState('');
  const [unitDetected, setUnitDetected] = useState('');
  const [rows, setRows] = useState<EditableScanRow[]>([]);
  const [rawLines, setRawLines] = useState<Array<{ label: string; rawValue: string }>>([]);
  const [showRawOcr, setShowRawOcr] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const applyParsedScanResult = useCallback((result: ScanApiResult, notePrefix = '') => {
    const extractedRows = buildRowsFromScanResult(result);
    setRows(extractedRows);
    setScanNotes(notePrefix ? `${notePrefix} ${result.notes || ''}`.trim() : result.notes || '');
    setUnitDetected(result.unitDetected || '');
    const extractedRaw = (result.rawExtractedLines || [])
      .filter((x) => x && (x.label || x.rawValue))
      .map((x) => ({
        label: String(x.label || '').trim(),
        rawValue: String(x.rawValue || '').trim(),
      }));
    setRawLines(extractedRaw);
    if (extractedRows.length === 0) {
      setErrorMsg(
        extractedRaw.length > 0
          ? "텍스트는 읽었으나 기어 제원 항목명과 자동 매칭되지 않았습니다. 우측 상단 '원본 텍스트'를 확인하거나 제원표 영역만 크게 캡처해 다시 시도해 주세요."
          : '이미지에서 인식 가능한 기어 제원 수치를 찾지 못했습니다. 도면 제원표 영역을 확대해 다시 캡처해 주세요.'
      );
    }
  }, []);

  const runScan = useCallback(
    async (
      dataUrl: string,
      mimeType: string,
      hint: UnitHint,
      engineOverride?: OcrEngineMode,
      langOverride?: LocalOcrLangMode
    ) => {
      const targetEngine: OcrEngineMode = isFileProtocol ? 'local' : (engineOverride ?? ocrEngine);
      const targetLang: LocalOcrLangMode = langOverride ?? ocrLang;

      setScanning(true);
      setErrorMsg('');
      setScanNotes('');
      setUnitDetected('');
      setRawLines([]);
      setShowRawOcr(false);
      setOcrProgress(
        targetEngine === 'local'
          ? { stage: '이미지 전처리 준비 중...', progress: 5 }
          : { stage: '서버 AI 분석 요청 중...', progress: 25 }
      );

      const executeLocal = async (fallbackPrefix = '') => {
        const localResult = await runLocalGearOcr(
          dataUrl,
          hint,
          gearType,
          targetLang,
          (p) => setOcrProgress(p)
        );
        applyParsedScanResult(localResult, fallbackPrefix);
      };

      try {
        if (targetEngine === 'local') {
          await executeLocal();
          return;
        }

        // Server AI mode with automatic fallback to browser-local OCR when API is unavailable
        try {
          const res = await fetch('/api/gear/scan-spec', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageBase64: dataUrl,
              mimeType,
              unitHint: hint,
              currentGearType: gearType,
            }),
          });
          const ct = res.headers.get('content-type') || '';
          if (!ct.includes('application/json')) {
            await executeLocal('[로컬 OCR 자동 전환] 서버 API가 없는 환경이어서 브라우저 로컬 OCR로 분석했습니다.');
            return;
          }
          const payload = (await res.json()) as {
            ok?: boolean;
            result?: ScanApiResult;
            error?: string;
          };
          if (!res.ok || !payload.result) {
            setErrorMsg(payload.error || '서버 AI 이미지 분석에 실패했습니다. 로컬 OCR 모드로 전환해 다시 시도해 보세요.');
            setRows([]);
            return;
          }
          applyParsedScanResult(payload.result);
        } catch {
          await executeLocal('[로컬 OCR 자동 전환] 서버 연결에 실패하여 브라우저 로컬 OCR로 분석했습니다.');
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? `OCR 분석 오류: ${err.message}`
            : '이미지를 분석하는 중 오류가 발생했습니다.'
        );
      } finally {
        setScanning(false);
        setOcrProgress(null);
      }
    },
    [applyParsedScanResult, gearType, isFileProtocol, ocrEngine, ocrLang]
  );

  const ingestImageBlob = useCallback(
    async (blob: Blob) => {
      setErrorMsg('');
      try {
        const { dataUrl, mimeType } = await normalizeImageFile(blob);
        setImageDataUrl(dataUrl);
        setImageMime(mimeType);
        void runScan(dataUrl, mimeType, unitHint);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : '이미지를 불러올 수 없습니다.');
      }
    },
    [runScan, unitHint]
  );

  // Listen for Ctrl+V / Cmd+V paste anywhere while modal is open
  useEffect(() => {
    if (!isOpen) return;

    const handleWindowPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void ingestImageBlob(file);
            return;
          }
        }
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    window.addEventListener('paste', handleWindowPaste);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('paste', handleWindowPaste);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, ingestImageBlob, onClose]);

  const handleClipboardReadButton = async () => {
    setErrorMsg('');
    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      setErrorMsg('브라우저 보안 정책상 키보드의 Ctrl+V (또는 Cmd+V)로 이미지를 바로 붙여넣어 주세요.');
      return;
    }
    try {
      const clipItems = await navigator.clipboard.read();
      for (const clipItem of clipItems) {
        const imgType = clipItem.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await clipItem.getType(imgType);
          void ingestImageBlob(blob);
          return;
        }
      }
      setErrorMsg('클립보드에 복사된 이미지가 없습니다. 도면을 캡처(Win+Shift+S)한 뒤 Ctrl+V로 붙여넣으세요.');
    } catch {
      setErrorMsg('클립보드 접근이 차단되었습니다. 팝업 안에서 Ctrl+V (또는 Cmd+V)를 눌러 이미지를 붙여넣으세요.');
    }
  };

  const enabledRows = useMemo(() => rows.filter((r) => r.enabled), [rows]);

  const handleConfirmApply = () => {
    const basicSpecs: Partial<GearDesignSpecs> = {};
    const bevelSpecs: Partial<BevelGearSpecs> = {};
    const fineTune: Partial<GearFineTuneSpecs> = {};
    const fineTuneTolerances: GearFineTuneTolerances = {};
    const matchedItems: ParsedMatchedItem[] = [];
    let nextGearType: GearType | undefined;

    for (const row of enabledRows) {
      if (row.kind === 'gearType') {
        if (VALID_GEAR_TYPES.includes(row.valueStr as GearType)) {
          nextGearType = row.valueStr as GearType;
          matchedItems.push({
            key: 'gearType',
            section: '기어종류',
            label: '기어종류',
            valueDisplay: nextGearType,
          });
        }
        continue;
      }

      if (row.kind === 'bevelText') {
        const trimmed = row.valueStr.trim();
        if (trimmed) {
          if (row.key === 'handOfSpiral') {
            bevelSpecs.handOfSpiral = trimmed.toUpperCase().startsWith('L') ? 'LH' : 'RH';
          } else {
            (bevelSpecs as Record<string, unknown>)[row.key] = trimmed;
          }
          matchedItems.push({
            key: row.key,
            section: row.section,
            label: row.label,
            valueDisplay: trimmed,
          });
        }
        continue;
      }

      if (row.kind === 'bevelAngle') {
        const degVal = parseDegMinInput(row.valueStr);
        if (degVal !== null && Number.isFinite(degVal) && degVal >= -30 && degVal < 180) {
          (bevelSpecs as Record<string, unknown>)[row.key] = Number(degVal.toFixed(4));
          matchedItems.push({
            key: row.key,
            section: row.section,
            label: row.label,
            valueDisplay: formatDegMin(degVal),
          });
        }
        continue;
      }

      if (row.kind === 'bevelNum') {
        const numB = row.valueStr.trim() ? evaluateMathExpression(row.valueStr) : null;
        if (numB !== null && Number.isFinite(numB) && numB >= 0) {
          (bevelSpecs as Record<string, unknown>)[row.key] = numB;
          if (row.key === 'cutterRadius' && row.unitMeta) {
            bevelSpecs.cutterRadiusUnit = row.unitMeta;
          }
          if (row.key === 'minWheelEdgeRadius' && row.unitMeta) {
            bevelSpecs.minWheelEdgeRadiusUnit = row.unitMeta;
          }
          matchedItems.push({
            key: row.key,
            section: row.section,
            label: row.label,
            valueDisplay: String(numB),
          });
        }
        continue;
      }

      const isAngleSpec =
        row.kind === 'spec' &&
        (row.key === 'shaftAngle' || row.key === 'pressureAngle' || row.key === 'helixAngle');
      const dmsSpecVal = isAngleSpec ? parseDegMinInput(row.valueStr) : null;
      const numVal =
        dmsSpecVal !== null
          ? dmsSpecVal
          : row.valueStr.trim()
          ? evaluateMathExpression(row.valueStr)
          : null;

      if (row.kind === 'spec') {
        if (numVal !== null && Number.isFinite(numVal)) {
          const finalVal = row.roundInt ? Math.round(numVal) : numVal;
          const sKey = row.key as keyof GearDesignSpecs;
          (basicSpecs as Record<string, unknown>)[sKey] = finalVal;
          if (sKey === 'filletRootRadius') {
            basicSpecs.splineRootType = finalVal === 0 ? 'Flat Root' : 'Fillet Root';
          }
          matchedItems.push({
            key: row.key,
            section: row.section,
            label: row.label,
            valueDisplay: String(finalVal),
          });
        }
        continue;
      }

      // fineTune
      const ftKey = row.key as keyof GearFineTuneSpecs;
      const validVal =
        numVal !== null &&
        Number.isFinite(numVal) &&
        (row.allowZero ? numVal >= 0 : numVal > 0);
      if (validVal && numVal !== null) {
        fineTune[ftKey] = numVal;
      }
      const tMin = row.tolMin.trim();
      const tMax = row.tolMax.trim();
      if (tMin || tMax) {
        fineTuneTolerances[ftKey] = {
          ...(tMin ? { min: tMin.slice(0, 24) } : {}),
          ...(tMax ? { max: tMax.slice(0, 24) } : {}),
        };
      }
      if (validVal || tMin || tMax) {
        matchedItems.push({
          key: row.key,
          section: row.section,
          label: row.label,
          valueDisplay: validVal && numVal !== null ? String(numVal) : '(공차만)',
          tolDisplay: tMin || tMax ? `${tMin || '-'} ~ ${tMax || '-'}` : undefined,
        });
      }
    }

    onApply({
      gearType: nextGearType,
      basicSpecs,
      bevelSpecs: Object.keys(bevelSpecs).length > 0 ? bevelSpecs : undefined,
      fineTune,
      fineTuneTolerances,
      matchedItems,
      unmatchedLines: [],
    });
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-indigo-100 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center shrink-0">
              <ScanLine className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                기어 재원 이미지 스캔 (OCR 자동 기입)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                대상: {gearName} ({gearType}) — 브라우저 로컬 OCR 지원 · 도면 제원표 캡처 후 <strong className="text-slate-700 dark:text-slate-200">Ctrl+V</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0">
          {/* Left: Image Paste / Drop / Preview */}
          <div className="lg:col-span-5 flex flex-col gap-2.5">
            {/* Controls Bar */}
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void ingestImageBlob(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => void handleClipboardReadButton()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>붙여넣기 (Ctrl+V)</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>이미지 선택</span>
                </button>
              </div>

              <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5 text-[10px]">
                {(
                  [
                    { key: 'auto', label: '단위 자동' },
                    { key: 'mm', label: 'mm' },
                    { key: 'inch', label: 'inch→mm' },
                  ] as const
                ).map((u) => (
                  <button
                    key={u.key}
                    type="button"
                    onClick={() => {
                      setUnitHint(u.key);
                      if (imageDataUrl && !scanning) {
                        void runScan(imageDataUrl, imageMime, u.key);
                      }
                    }}
                    className={`px-1.5 py-0.5 rounded font-semibold cursor-pointer ${
                      unitHint === u.key
                        ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
            </div>

            {/* OCR Engine & Language Bar */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="inline-flex items-center gap-1">
                <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mr-0.5">
                  인식 엔진
                </span>
                <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => {
                      setOcrEngine('local');
                      if (imageDataUrl && !scanning) {
                        void runScan(imageDataUrl, imageMime, unitHint, 'local');
                      }
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold cursor-pointer ${
                      ocrEngine === 'local' || isFileProtocol
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-700'
                    }`}
                    title="서버 없이 브라우저 내부 WASM으로 직접 OCR 실행 (로컬 HTML 지원)"
                  >
                    <Cpu className="w-3 h-3" />
                    <span>로컬 OCR</span>
                  </button>
                  {!isFileProtocol && (
                    <button
                      type="button"
                      onClick={() => {
                        setOcrEngine('server');
                        if (imageDataUrl && !scanning) {
                          void runScan(imageDataUrl, imageMime, unitHint, 'server');
                        }
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold cursor-pointer ${
                        ocrEngine === 'server'
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-700'
                      }`}
                      title="백엔드 서버 AI Vision으로 복합 표 인식 (서버 미응답 시 로컬 OCR 자동 전환)"
                    >
                      <Cloud className="w-3 h-3" />
                      <span>서버 AI</span>
                    </button>
                  )}
                </div>
              </div>

              {(ocrEngine === 'local' || isFileProtocol) && (
                <div className="inline-flex items-center gap-1">
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    언어
                  </span>
                  <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-[10px]">
                    {(
                      [
                        { key: 'kor+eng', label: '한+영' },
                        { key: 'eng', label: '영문(빠름)' },
                      ] as const
                    ).map((langOpt) => (
                      <button
                        key={langOpt.key}
                        type="button"
                        onClick={() => {
                          setOcrLang(langOpt.key);
                          if (imageDataUrl && !scanning) {
                            void runScan(imageDataUrl, imageMime, unitHint, 'local', langOpt.key);
                          }
                        }}
                        className={`px-1.5 py-0.5 rounded font-semibold cursor-pointer ${
                          ocrLang === langOpt.key
                            ? 'bg-slate-800 dark:bg-indigo-500 text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {langOpt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Paste & Drop Canvas */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                const f = Array.from(e.dataTransfer.files).find((file) =>
                  file.type.startsWith('image/')
                );
                if (f) void ingestImageBlob(f);
              }}
              className={`relative flex-1 min-h-[260px] rounded-xl border-2 border-dashed flex flex-col items-center justify-center overflow-hidden transition-colors ${
                isDragOver
                  ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-950'
              }`}
            >
              {imageDataUrl ? (
                <>
                  <img
                    src={imageDataUrl}
                    alt="스캔 대상 기어 제원표"
                    className="max-h-[340px] w-full object-contain p-2"
                  />
                  <div className="absolute top-2 right-2 flex items-center gap-1">
                    <button
                      type="button"
                      disabled={scanning}
                      onClick={() => void runScan(imageDataUrl, imageMime, unitHint)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 shadow-xs hover:border-indigo-400 disabled:opacity-50 cursor-pointer"
                      title="현재 이미지를 다시 분석"
                    >
                      <RefreshCw className={`w-3 h-3 ${scanning ? 'animate-spin' : ''}`} />
                      <span>재분석</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setImageDataUrl(null);
                        setRows([]);
                        setRawLines([]);
                        setScanNotes('');
                        setErrorMsg('');
                      }}
                      className="p-1 rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-rose-600 shadow-xs cursor-pointer"
                      title="이미지 지우기"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </>
              ) : (
                <div className="p-6 text-center space-y-2.5 max-w-xs">
                  <div className="w-11 h-11 mx-auto rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center">
                    <ClipboardPaste className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                  </div>
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    도면 제원표 이미지를 붙여넣기 (Ctrl+V)
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    CAD 도면·PDF·엑셀 캡처(Win+Shift+S / Cmd+Shift+4)를 복사한 뒤 이 창에서 바로 <strong className="text-slate-700 dark:text-slate-200">Ctrl+V</strong> 하거나 이미지를 드래그해 넣으세요.
                  </p>
                  <p className="text-[10px] text-slate-400">
                    모듈/D.P, 잇수, 압력각, 치저경, TIF, SAP(Form dia), Pin dia, 걸치기, 공차(min-max) 자동 추출
                  </p>
                </div>
              )}

              {scanning && (
                <div className="absolute inset-0 bg-white/92 dark:bg-slate-950/92 flex flex-col items-center justify-center gap-2.5 p-5">
                  <Loader2 className="w-7 h-7 text-indigo-600 animate-spin" />
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100 text-center">
                    {ocrProgress?.stage || '도면 재원 OCR 분석 중...'}
                  </div>
                  {ocrProgress && (
                    <div className="w-full max-w-[240px] space-y-1">
                      <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-indigo-600 dark:bg-indigo-400 transition-all duration-200"
                          style={{ width: `${Math.max(4, Math.min(100, ocrProgress.progress))}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        <span>{ocrEngine === 'local' || isFileProtocol ? 'Tesseract WASM (로컬)' : '서버 AI'}</span>
                        <span>{ocrProgress.progress}%</span>
                      </div>
                    </div>
                  )}
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400 text-center">
                    {ocrEngine === 'local' || isFileProtocol
                      ? '브라우저 내부에서 이미지 보정·문자 인식·제원 매핑을 수행하고 있습니다.'
                      : '항목·치수·공차(min/max) 및 단위를 자동으로 판별하고 있습니다.'}
                  </div>
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 px-3 py-2 text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {scanNotes && !errorMsg && (
              <div className="px-3 py-2 text-[11px] text-indigo-900 dark:text-indigo-200 bg-indigo-50/80 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-800 rounded-lg">
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <span className="font-bold">스캔 요약</span>
                  {unitDetected && (
                    <span className="px-1.5 py-0.2 rounded bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-700 text-[10px] font-mono font-semibold">
                      감지 단위: {unitDetected}
                    </span>
                  )}
                </div>
                <p className="text-[10.5px] leading-relaxed">{scanNotes}</p>
              </div>
            )}
          </div>

          {/* Right: Recognized & Editable Specification Table */}
          <div className="lg:col-span-7 flex flex-col border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-50/40 dark:bg-slate-950 min-h-[300px]">
            <div className="px-3.5 py-2 bg-slate-100/80 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  OCR 인식 결과 ({enabledRows.length} / {rows.length}개 선택)
                </span>
                {rows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const allOn = enabledRows.length === rows.length;
                      setRows((prev) => prev.map((r) => ({ ...r, enabled: !allOn })));
                    }}
                    className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {enabledRows.length === rows.length ? '전체 해제' : '전체 선택'}
                  </button>
                )}
              </div>

              {rawLines.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowRawOcr((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:border-slate-400 cursor-pointer"
                >
                  <Eye className="w-3 h-3" />
                  <span>{showRawOcr ? '매핑 결과 보기' : `원본 텍스트 (${rawLines.length})`}</span>
                </button>
              )}
            </div>

            <div className="flex-1 max-h-[380px] overflow-y-auto">
              {showRawOcr ? (
                <table className="w-full text-[11px] border-collapse">
                  <thead className="sticky top-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[10px] text-slate-500">
                    <tr>
                      <th className="py-1.5 px-3 text-left">도면 항목명 (OCR)</th>
                      <th className="py-1.5 px-3 text-right">추출 원문</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900/50">
                    {rawLines.map((ln, idx) => (
                      <tr key={idx}>
                        <td className="py-1.5 px-3 font-medium text-slate-700 dark:text-slate-300">
                          {ln.label || '-'}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono text-slate-900 dark:text-slate-100">
                          {ln.rawValue || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : rows.length === 0 ? (
                <div className="h-64 flex flex-col items-center justify-center px-6 text-center text-xs text-slate-400 gap-1.5">
                  <ScanLine className="w-6 h-6 text-slate-300 dark:text-slate-600" />
                  <div>왼쪽 영역에 도면 제원표 이미지를 붙여넣으면</div>
                  <div>자동 분석된 항목과 공차가 여기에 표시됩니다.</div>
                </div>
              ) : (
                <table className="w-full text-[11px] border-collapse">
                  <thead className="sticky top-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[10px] text-slate-500">
                    <tr>
                      <th className="py-1.5 pl-2.5 pr-1 w-7 text-center">적용</th>
                      <th className="py-1.5 px-2 text-left">구분</th>
                      <th className="py-1.5 px-2 text-left">항목</th>
                      <th className="py-1.5 px-1.5 text-right">인식값 (수정 가능)</th>
                      <th className="py-1.5 px-1 text-right">min</th>
                      <th className="py-1.5 pl-1 pr-2.5 text-right">max</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900/50">
                    {rows.map((row) => (
                      <tr
                        key={row.id}
                        className={row.enabled ? '' : 'opacity-45 bg-slate-50 dark:bg-slate-950'}
                      >
                        <td className="py-1 pl-2.5 pr-1 text-center">
                          <input
                            type="checkbox"
                            checked={row.enabled}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, enabled: e.target.checked } : r
                                )
                              )
                            }
                            className="rounded border-slate-300 text-indigo-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-1 px-2 text-[10px] text-slate-500 whitespace-nowrap">
                          {row.section}
                        </td>
                        <td className="py-1 px-2 font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                          {row.label}
                        </td>
                        <td className="py-1 px-1.5 text-right">
                          {row.kind === 'gearType' ? (
                            <select
                              value={row.valueStr}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((r) =>
                                    r.id === row.id ? { ...r, valueStr: e.target.value } : r
                                  )
                                )
                              }
                              className="px-1.5 py-0.5 text-[11px] font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-indigo-700 dark:text-indigo-300"
                            >
                              {VALID_GEAR_TYPES.map((gt) => (
                                <option key={gt} value={gt}>
                                  {gt}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              value={row.valueStr}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((r) =>
                                    r.id === row.id ? { ...r, valueStr: e.target.value } : r
                                  )
                                )
                              }
                              className="w-24 text-right px-1.5 py-0.5 text-[11px] font-mono font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-blue-700 dark:text-blue-300 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                            />
                          )}
                        </td>
                        <td className="py-1 px-1 text-right">
                          {row.kind === 'fineTune' ? (
                            <input
                              type="text"
                              value={row.tolMin}
                              placeholder="-"
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((r) =>
                                    r.id === row.id ? { ...r, tolMin: e.target.value } : r
                                  )
                                )
                              }
                              className="w-16 text-right px-1 py-0.5 text-[10.5px] font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-emerald-700 dark:text-emerald-400"
                            />
                          ) : (
                            <span className="text-slate-300 dark:text-slate-700">-</span>
                          )}
                        </td>
                        <td className="py-1 pl-1 pr-2.5 text-right">
                          {row.kind === 'fineTune' ? (
                            <input
                              type="text"
                              value={row.tolMax}
                              placeholder="-"
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((r) =>
                                    r.id === row.id ? { ...r, tolMax: e.target.value } : r
                                  )
                                )
                              }
                              className="w-16 text-right px-1 py-0.5 text-[10.5px] font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-emerald-700 dark:text-emerald-400"
                            />
                          ) : (
                            <span className="text-slate-300 dark:text-slate-700">-</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 shrink-0">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            인식된 수치를 확인·수정한 뒤 적용하면 기본 정보 · 치형 세부 · 전위량 상세 · 두께 측정에 자동 기입됩니다.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-200/70 dark:bg-slate-800 rounded-lg cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              disabled={enabledRows.length === 0 || scanning}
              onClick={handleConfirmApply}
              style={{ backgroundColor: 'var(--agear-accent)' }}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white rounded-lg hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{enabledRows.length}개 항목 자동 기입</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
