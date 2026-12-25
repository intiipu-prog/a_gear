import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  Upload,
  X,
} from 'lucide-react';
import { GearDesignSpecs, GearType } from '../types/gear';
import {
  downloadGearSpecTemplate,
  ImportSequenceMode,
  ParsedGearImport,
  parseGearSpecRows,
  parseGearSpecText,
  readExcelFileToSheets,
} from '../utils/gearSpecImport';

interface GearSpecImportModalProps {
  isOpen: boolean;
  gearName: string;
  gearType: GearType;
  specs: GearDesignSpecs;
  onClose: () => void;
  onApply: (parsed: ParsedGearImport) => void;
}

const SAMPLE_TEXT = `모듈: 2.25
잇수: 21
압력각: 20
비틀림각: 18
치폭: 28
축내경: 22
치저경\t45.182\t-0.020\t+0.010
TIF\t46.400\t-0.015\t+0.015
TIP Dia\t55.307\t-0.025\t0
Pin dia\t54.9623\t-0.030\t-0.010
기준핀: 3.89`;

export const GearSpecImportModal: React.FC<GearSpecImportModalProps> = ({
  isOpen,
  gearName,
  gearType,
  specs,
  onClose,
  onApply,
}) => {
  const [rawText, setRawText] = useState('');
  const [mode, setMode] = useState<ImportSequenceMode>('auto');
  const [excelSheets, setExcelSheets] = useState<{
    fileName: string;
    sheetNames: string[];
    activeSheet: string;
    sheets: Record<string, string[][]>;
  } | null>(null);
  const [fileError, setFileError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo<ParsedGearImport>(() => {
    if (excelSheets) {
      const rows = excelSheets.sheets[excelSheets.activeSheet] || [];
      return parseGearSpecRows(rows, mode);
    }
    return parseGearSpecText(rawText, mode);
  }, [excelSheets, rawText, mode]);

  if (!isOpen) return null;

  const handleFileChange = async (file?: File) => {
    if (!file) return;
    setFileError('');
    try {
      if (file.name.toLowerCase().endsWith('.txt') || file.name.toLowerCase().endsWith('.tsv')) {
        const text = await file.text();
        setExcelSheets(null);
        setRawText(text);
        return;
      }
      const res = await readExcelFileToSheets(file);
      if (res.sheetNames.length === 0) {
        setFileError('엑셀 파일에 시트가 없습니다.');
        return;
      }
      setExcelSheets({
        fileName: file.name,
        sheetNames: res.sheetNames,
        activeSheet: res.sheetNames[0],
        sheets: res.sheets,
      });
    } catch (err) {
      setFileError(
        err instanceof Error ? err.message : '파일을 읽는 중 오류가 발생했습니다.'
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-4 h-4 text-blue-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                기어 제원 일괄 입력 (엑셀 · 스프레드시트 · 텍스트)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                대상: {gearName} ({gearType}) — 엑셀 파일 업로드 또는 시트/텍스트 복사 붙여넣기
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Input Source */}
          <div className="lg:col-span-6 space-y-3">
            {/* Excel Upload + Template */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    void handleFileChange(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-md hover:opacity-90 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>엑셀 / CSV 불러오기</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadGearSpecTemplate(gearName, gearType, specs)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>엑셀 양식</span>
                </button>
              </div>

              {excelSheets && (
                <button
                  type="button"
                  onClick={() => setExcelSheets(null)}
                  className="text-[11px] font-medium text-rose-600 hover:underline cursor-pointer"
                >
                  텍스트 모드로 전환
                </button>
              )}
            </div>

            {fileError && (
              <div className="px-3 py-2 text-xs text-rose-700 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg">
                {fileError}
              </div>
            )}

            {/* Mode selector */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 mr-1">
                인식 방식:
              </span>
              {(
                [
                  { key: 'auto', label: '자동 인식 (항목명+값)' },
                  { key: 'detailSequence', label: '치형 세부 순서(치저경~걸치기)' },
                  { key: 'basicSequence', label: '기본 정보 순서(모듈~축내경)' },
                ] as const
              ).map((mOpt) => (
                <button
                  key={mOpt.key}
                  type="button"
                  onClick={() => setMode(mOpt.key)}
                  className={`px-2 py-1 text-[11px] font-medium rounded border cursor-pointer ${
                    mode === mOpt.key
                      ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700'
                      : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {mOpt.label}
                </button>
              ))}
            </div>

            {excelSheets ? (
              <div className="space-y-2 border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-slate-50/60 dark:bg-slate-950">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                    파일: {excelSheets.fileName}
                  </span>
                  {excelSheets.sheetNames.length > 1 && (
                    <select
                      value={excelSheets.activeSheet}
                      onChange={(e) =>
                        setExcelSheets((prev) =>
                          prev ? { ...prev, activeSheet: e.target.value } : null
                        )
                      }
                      className="px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                    >
                      {excelSheets.sheetNames.map((sn) => (
                        <option key={sn} value={sn}>
                          시트: {sn}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="max-h-56 overflow-auto border border-slate-200 dark:border-slate-800 rounded bg-white dark:bg-slate-900">
                  <table className="w-full text-[11px] font-mono border-collapse">
                    <tbody>
                      {(excelSheets.sheets[excelSheets.activeSheet] || [])
                        .slice(0, 30)
                        .map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className="border-b border-slate-100 dark:border-slate-800"
                          >
                            {row.slice(0, 6).map((cell, cIdx) => (
                              <td key={cIdx} className="py-1 px-2 truncate max-w-[110px]">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-slate-500" />
                    <span>스프레드시트 셀 복사 또는 텍스트 입력</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setRawText(SAMPLE_TEXT)}
                    className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    예시 채우기
                  </button>
                </div>
                <textarea
                  rows={11}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder={`엑셀 / 구글 스프레드시트에서 복사(Ctrl+C) 후 여기에 붙여넣거나(Ctrl+V), 아래와 같이 텍스트로 입력하세요.\n\n예시 1 (텍스트):\n모듈: 2.25\n잇수: 21\n치저경: 45.182  -0.020  +0.010\n\n예시 2 (엑셀 탭 구분):\n치저경\t45.182\t-0.020\t+0.010\nTIF\t46.400\t-0.015\t+0.015`}
                  className="w-full p-3 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>
            )}
          </div>

          {/* Right: Live Matched Preview */}
          <div className="lg:col-span-6 flex flex-col border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-slate-50/40 dark:bg-slate-950">
            <div className="px-3.5 py-2 bg-slate-100/80 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                인식 결과 미리보기 ({parsed.matchedItems.length}개 항목)
              </span>
              {parsed.unmatchedLines.length > 0 && (
                <span className="text-[10px] text-amber-600 dark:text-amber-400">
                  미인식 {parsed.unmatchedLines.length}줄
                </span>
              )}
            </div>

            <div className="flex-1 max-h-[300px] overflow-y-auto">
              {parsed.matchedItems.length === 0 ? (
                <div className="h-52 flex items-center justify-center px-4 text-center text-xs text-slate-400">
                  왼쪽에 엑셀 파일을 불러오거나 스프레드시트·텍스트 데이터를 입력하면 반영될 항목이 여기에 표시됩니다.
                </div>
              ) : (
                <table className="w-full text-xs border-collapse">
                  <thead className="sticky top-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[10px] text-slate-500">
                    <tr>
                      <th className="py-1.5 px-2.5 text-left">구분</th>
                      <th className="py-1.5 px-2 text-left">항목</th>
                      <th className="py-1.5 px-2 text-right">값</th>
                      <th className="py-1.5 px-2.5 text-right">공차 (min ~ max)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900/50">
                    {parsed.matchedItems.map((item) => (
                      <tr key={item.key}>
                        <td className="py-1.5 px-2.5 text-[10px] text-slate-500">
                          {item.section}
                        </td>
                        <td className="py-1.5 px-2 font-semibold text-slate-800 dark:text-slate-100">
                          {item.label}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-num text-blue-600 dark:text-blue-400 font-semibold">
                          {item.valueDisplay}
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                          {item.tolDisplay || '-'}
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
        <div className="flex items-center justify-between px-5 py-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            팁: 치형 세부 표의 입력칸에서 엑셀 범위를 바로 붙여넣기(Ctrl+V)해도 자동으로 행/열에 채워집니다.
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
              disabled={parsed.matchedItems.length === 0}
              onClick={() => {
                onApply(parsed);
                onClose();
              }}
              style={{ backgroundColor: 'var(--agear-accent)' }}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white rounded-lg hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{parsed.matchedItems.length}개 항목 적용하기</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
