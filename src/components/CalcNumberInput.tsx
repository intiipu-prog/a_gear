import React, { useEffect, useRef, useState } from 'react';
import {
  evaluateMathExpression,
  exceedsPlainDecimalLimit,
  formatFixedDecimals,
  hasMathExpression,
  roundToDecimals,
} from '../utils/mathEval';
import {
  ExcelCellCoord,
  excelCellAttrs,
  handleExcelGridKeyDown,
} from '../utils/excelGridNav';

interface CalcNumberInputProps {
  value: number | '';
  onCommit: (val: number | '') => void;
  /** Optional callback fired live while typing valid plain numbers (not partial formulas) */
  onLiveChange?: (val: number) => void;
  allowEmpty?: boolean;
  step?: number;
  min?: number;
  max?: number;
  integer?: boolean;
  /** Decimal precision for display & rounding when integer is false (default: 3) */
  decimals?: number;
  placeholder?: string;
  className?: string;
  title?: string;
  disabled?: boolean;
  /** Optional Excel-style keyboard navigation coordinate (↑/↓/←/→/Enter) */
  excelCell?: ExcelCellCoord;
}

/**
 * Numeric key-in input with built-in arithmetic self-calculation.
 * Users can type plain numbers (up to `decimals` decimal places, default 3) OR formulas like "2.25*2", "50-0.05", "(47.25+0.1)/2", "=25.4/16".
 * Pressing Enter or blurring evaluates, rounds, and commits the result.
 */
export const CalcNumberInput: React.FC<CalcNumberInputProps> = ({
  value,
  onCommit,
  onLiveChange,
  allowEmpty = false,
  step = 0.1,
  min,
  max,
  integer = false,
  decimals = 3,
  placeholder,
  className = '',
  title,
  disabled = false,
  excelCell,
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');
  const cancelledRef = useRef(false);
  const dirtyRef = useRef(false);

  const formatNum = (n: number): string =>
    integer ? String(Math.round(n)) : formatFixedDecimals(n, decimals);

  const externalStr = value === '' || !Number.isFinite(value) ? '' : formatNum(value);

  useEffect(() => {
    if (!focused) {
      setDraft(externalStr);
    }
  }, [externalStr, focused]);

  const clampAndRound = (rawNum: number): number => {
    let n = integer ? Math.round(rawNum) : roundToDecimals(rawNum, decimals);
    if (min !== undefined && n < min) n = min;
    if (max !== undefined && n > max) n = max;
    return integer ? Math.round(n) : roundToDecimals(n, decimals);
  };

  const commitDraft = () => {
    if (!dirtyRef.current) return;
    dirtyRef.current = false;

    const trimmed = draft.trim();
    if (trimmed === '') {
      if (allowEmpty) {
        if (value !== '') onCommit('');
      }
      return;
    }
    const evaluated = evaluateMathExpression(trimmed);
    if (evaluated !== null) {
      const finalVal = clampAndRound(evaluated);
      const currentComparable = typeof value === 'number' ? clampAndRound(value) : value;
      if (finalVal !== currentComparable) {
        onCommit(finalVal);
      }
    }
  };

  const showPreview = focused && hasMathExpression(draft);
  const previewVal = showPreview ? evaluateMathExpression(draft) : null;

  return (
    <span className="relative inline-flex items-center w-full">
      <input
        type="text"
        inputMode="decimal"
        disabled={disabled}
        {...excelCellAttrs(excelCell)}
        value={focused ? draft : externalStr}
        placeholder={placeholder}
        title={
          title ||
          (integer
            ? '정수 또는 수식 직접 입력 (예: 20+4)'
            : `숫자(소수점 ${decimals}자리) 또는 수식 직접 입력 (예: 25.4/16, 42+0.05)`)
        }
        onFocus={(e) => {
          cancelledRef.current = false;
          dirtyRef.current = false;
          setDraft(externalStr);
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const nextText = e.target.value;
          if (
            !integer &&
            nextText.length === draft.length + 1 &&
            exceedsPlainDecimalLimit(nextText, decimals)
          ) {
            return;
          }
          dirtyRef.current = true;
          setDraft(nextText);

          if (nextText.trim() === '' && allowEmpty) {
            onCommit('');
            return;
          }

          // Live update only when user typed a plain numeric value (avoid jumping mid-formula)
          if (!hasMathExpression(nextText)) {
            const plain = Number(nextText.trim().replace(/,/g, ''));
            if (
              nextText.trim() !== '' &&
              nextText.trim() !== '-' &&
              nextText.trim() !== '+' &&
              !nextText.trim().endsWith('.') &&
              Number.isFinite(plain)
            ) {
              const finalVal = clampAndRound(plain);
              if (onLiveChange) {
                onLiveChange(finalVal);
              }
            }
          }
        }}
        onBlur={() => {
          setFocused(false);
          if (cancelledRef.current) {
            cancelledRef.current = false;
            dirtyRef.current = false;
            return;
          }
          commitDraft();
        }}
        onKeyDown={(e) => {
          if (excelCell && handleExcelGridKeyDown(e)) {
            return;
          }
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            cancelledRef.current = true;
            dirtyRef.current = false;
            setDraft(externalStr);
            setFocused(false);
            e.currentTarget.blur();
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const current =
              evaluateMathExpression(draft) ?? (typeof value === 'number' ? value : 0);
            const delta = e.key === 'ArrowUp' ? step : -step;
            const stepped = clampAndRound(current + delta);
            dirtyRef.current = false;
            setDraft(formatNum(stepped));
            onCommit(stepped);
          }
        }}
        className={className}
      />
      {showPreview && previewVal !== null && (
        <span className="pointer-events-none absolute -top-5 right-0 z-30 px-1.5 py-0.5 rounded bg-slate-900 dark:bg-blue-600 text-white text-[9.5px] font-mono-num font-semibold shadow-md whitespace-nowrap">
          = {formatNum(clampAndRound(previewVal))}
        </span>
      )}
    </span>
  );
};
