import React, { useEffect } from 'react';
import { Eye, EyeOff, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import {
  DiameterLinePattern,
  DiameterLineStyle,
  DiameterLineStyleMap,
  GearDiameterLineKey,
} from '../types/gear';
import {
  DEFAULT_DIAMETER_LINE_STYLES,
  DIAMETER_LINE_META,
  LINE_PATTERN_OPTIONS,
  getSvgDashArray,
  resolveDiameterLineStyles,
} from '../utils/diameterLineStyles';
import { CalcNumberInput } from './CalcNumberInput';

interface DiameterLineSettingsContentProps {
  diameterLineStyles?: DiameterLineStyleMap;
  onChangeLineStyles: (next: DiameterLineStyleMap) => void;
  requireUnlock: (action: () => void, desc?: string) => void;
  compact?: boolean;
}

export const DiameterLineSettingsContent: React.FC<DiameterLineSettingsContentProps> = ({
  diameterLineStyles,
  onChangeLineStyles,
  requireUnlock,
  compact = false,
}) => {
  const resolvedLineStyles = resolveDiameterLineStyles(diameterLineStyles);

  const updateOne = (key: GearDiameterLineKey, patch: Partial<DiameterLineStyle>) => {
    requireUnlock(() => {
      onChangeLineStyles({
        ...resolvedLineStyles,
        [key]: { ...resolvedLineStyles[key], ...patch },
      });
    }, '치수선 스타일을 변경하려면 비밀번호를 입력하세요.');
  };

  const handleToggleAll = () => {
    requireUnlock(() => {
      const nextAll = { ...resolvedLineStyles };
      const anyHidden = DIAMETER_LINE_META.some((m) => !nextAll[m.key].visible);
      DIAMETER_LINE_META.forEach((m) => {
        nextAll[m.key] = { ...nextAll[m.key], visible: anyHidden };
      });
      onChangeLineStyles(nextAll);
    }, '치수선 일괄 표시를 변경하려면 비밀번호를 입력하세요.');
  };

  const handleResetDefaults = () => {
    requireUnlock(() => {
      onChangeLineStyles(resolveDiameterLineStyles(DEFAULT_DIAMETER_LINE_STYLES));
    }, '치수선 설정을 기본값으로 초기화하려면 비밀번호를 입력하세요.');
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {!compact ? (
          <div>
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                각 경(직경) 및 시뮬레이션 선 색상 · 크기 · 형식 설정
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              2D · 치형상세 (2D) · 3D 뷰포트 및 확대 팝업에서 각 직경과 공정검토 시뮬레이션 선의 표시 여부, 색상, 굵기, 선 형식을 지정합니다.
            </p>
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            변경 내용은 2D · 치형상세 (2D) · 3D 뷰포트에 즉시 반영됩니다.
          </p>
        )}

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>전체 표시/해제</span>
          </button>

          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:border-rose-300 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>기본값 복원</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
              <th className="py-2 px-3 text-center w-16">표시</th>
              <th className="py-2 px-3 text-left">경 / 측정 항목</th>
              <th className="py-2 px-3 text-left">선 색상</th>
              <th className="py-2 px-3 text-left">선 크기 (굵기)</th>
              <th className="py-2 px-3 text-left">선 형식</th>
              <th className="py-2 px-3 text-center w-28">미리보기</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {DIAMETER_LINE_META.map((meta) => {
              const st = resolvedLineStyles[meta.key];
              return (
                <tr key={meta.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2 px-3 text-center">
                    <button
                      type="button"
                      onClick={() => updateOne(meta.key, { visible: !st.visible })}
                      title={st.visible ? '표시 숨기기' : '표시 켜기'}
                      className={`inline-flex items-center justify-center w-7 h-7 rounded-md border cursor-pointer ${
                        st.visible
                          ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400'
                          : 'bg-slate-100 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-400'
                      }`}
                    >
                      {st.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                  </td>

                  <td className="py-2 px-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0">
                        {meta.symbol}
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {meta.label}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">{meta.desc}</div>
                      </div>
                    </div>
                  </td>

                  <td className="py-2 px-3">
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={st.color}
                        onChange={(e) => updateOne(meta.key, { color: e.target.value })}
                        className="w-8 h-7 p-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 cursor-pointer"
                      />
                      <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 uppercase">
                        {st.color}
                      </span>
                    </div>
                  </td>

                  <td className="py-2 px-3">
                    <div className="flex items-center gap-2 min-w-[165px]">
                      <input
                        type="range"
                        min={0.4}
                        max={3.0}
                        step={0.1}
                        value={st.width}
                        onChange={(e) => updateOne(meta.key, { width: Number(e.target.value) })}
                        className="w-20 accent-blue-600 cursor-pointer"
                      />
                      <div className="w-12">
                        <CalcNumberInput
                          value={Number(st.width.toFixed(1))}
                          min={0.4}
                          max={3.0}
                          step={0.1}
                          decimals={1}
                          onCommit={(val) => {
                            if (typeof val === 'number' && Number.isFinite(val)) {
                              updateOne(meta.key, {
                                width: Math.min(3.0, Math.max(0.4, Number(val.toFixed(1)))),
                              });
                            }
                          }}
                          className="w-12 text-right px-1.5 py-0.5 text-[11px] font-mono-num font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-100"
                        />
                      </div>
                      <span className="font-mono text-[10px] text-slate-400">x</span>
                    </div>
                  </td>

                  <td className="py-2 px-3">
                    <select
                      value={st.pattern}
                      onChange={(e) =>
                        updateOne(meta.key, {
                          pattern: e.target.value as DiameterLinePattern,
                        })
                      }
                      className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 cursor-pointer"
                    >
                      {LINE_PATTERN_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </td>

                  <td className="py-2 px-3 text-center">
                    <div className="inline-flex items-center justify-center px-2 py-1 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
                      <svg width="78" height="16" viewBox="0 0 78 16">
                        <line
                          x1="4"
                          y1="8"
                          x2="74"
                          y2="8"
                          stroke={st.color}
                          strokeWidth={Math.max(1, st.width * 1.8)}
                          strokeDasharray={getSvgDashArray(st.pattern, 2.5)}
                          strokeLinecap="round"
                          opacity={st.visible ? 1 : 0.28}
                        />
                      </svg>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

interface DiameterLineSettingsModalProps {
  isOpen: boolean;
  diameterLineStyles?: DiameterLineStyleMap;
  onChangeLineStyles: (next: DiameterLineStyleMap) => void;
  requireUnlock: (action: () => void, desc?: string) => void;
  onClose: () => void;
}

export const DiameterLineSettingsModal: React.FC<DiameterLineSettingsModalProps> = ({
  isOpen,
  diameterLineStyles,
  onChangeLineStyles,
  requireUnlock,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/65 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-blue-600 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              치수선 스타일 (각 경 기준선 · 시뮬레이션 스타일)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            title="닫기 (ESC)"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto flex-1">
          <DiameterLineSettingsContent
            diameterLineStyles={diameterLineStyles}
            onChangeLineStyles={onChangeLineStyles}
            requireUnlock={requireUnlock}
            compact
          />
        </div>

        <div className="flex items-center justify-end px-5 py-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 shrink-0">
          <button
            type="button"
            onClick={onClose}
            style={{ backgroundColor: 'var(--agear-accent)' }}
            className="px-4 py-1.5 text-xs font-semibold text-white rounded-lg hover:opacity-90 cursor-pointer"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
};
