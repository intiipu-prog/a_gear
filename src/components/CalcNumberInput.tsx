Command exited with code 0.

Command output:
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
  /** Optional callback fired live while typing valid plain numbers within [min, max] */
  onLiveChange?: (val: number) => void;
  /** Optional callback fired when input fails formula evaluation or violates min/max bounds */
  onInvalid?: (reason: string) => void;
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
  /** When true, input acts as read-only and notifies caller on click/edit attempt instead of popping password modal */
  locked?: boolean;
  onLockedClick?: () => void;
  /** Optional Excel-style keyboard navigation coordinate (↑/↓/←/→/Enter) */
  excelCell?: ExcelCellCoord;
}

/**
 * Numeric key-in input with built-in arithmetic self-calculation and visible validation feedback.
 * Rejects unparseable text or out-of-range values with an accessible warning banner instead of silently overwriting.
 */
export const CalcNumberInput: React.FC<CalcNumberInputProps> = ({
  value,
  onCommit,
  onLiveChange,
  onInvalid,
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
  locked = false,
  onLockedClick,
  excelCell,
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const cancelledRef = useRef(false);
  const dirtyRef = useRef(false);
  const initialValueRef = useRef<number | ''>(value);
  const warningTimerRef = useRef<number | null>(null);

  const formatNum = (n: number): string =>
    integer ? String(Math.round(n)) : formatFixedDecimals(n, decimals);

  const formatExternal = (v: number | ''): string =>
    v === '' || !Number.isFinite(v) ? '' : formatNum(v);

  const externalStr = formatExternal(value);

  useEffect(() => {
    if (!focused) {
      setDraft(externalStr);
    }
  }, [externalStr, focused]);

  useEffect(() => {
    return () => {
      if (warningTimerRef.current !== null) {
        window.clearTimeout(warningTimerRef.current);
      }
    };
  }, []);

  const triggerWarning = (message: string) => {
    setWarningMsg(message);
    onInvalid?.(message);
    if (warningTimerRef.current !== null) {
      window.clearTimeout(warningTimerRef.current);
    }
    warningTimerRef.current = window.setTimeout(() => {
      setWarningMsg(null);
      warningTimerRef.current = null;
    }, 3200);
  };

  const clearWarning = () => {
    if (warningTimerRef.current !== null) {
      window.clearTimeout(warningTimerRef.current);
      warningTimerRef.current = null;
    }
    if (warningMsg !== null) setWarningMsg(null);
  };

  const roundValue = (rawNum: number): number =>
    integer ? Math.round(rawNum) : roundToDecimals(rawNum, decimals);

  const clampAndRound = (rawNum: number): number => {
    let n = roundValue(rawNum);
    if (min !== undefined && n < min) n = min;
    if (max !== undefined && n > max) n = max;
    return roundValue(n);
  };

  const restoreInitialValue = () => {
    const initial = initialValueRef.current;
    setDraft(formatExternal(initial));
    if (value !== initial) {
      onCommit(initial);
    }
  };

  const commitDraft = () => {
    if (locked || !dirtyRef.current) return;
    dirtyRef.current = false;

    const trimmed = draft.trim();
    if (trimmed === '') {
      if (allowEmpty) {
        clearWarning();
        if (value !== '') onCommit('');
      } else {
        restoreInitialValue();
        triggerWarning('값을 입력해 주세요.');
      }
      return;
    }

    const evaluated = evaluateMathExpression(trimmed);
    if (evaluated === null || !Number.isFinite(evaluated)) {
      restoreInitialValue();
      triggerWarning('수식을 계산할 수 없습니다.');
      return;
    }

    const rounded = roundValue(evaluated);
    if (min !== undefined && rounded < min) {
      restoreInitialValue();
      triggerWarning(`${min} 이상 입력해 주세요.`);
      return;
    }
    if (max !== undefined && rounded > max) {
      restoreInitialValue();
      triggerWarning(`${max} 이하로 입력해 주세요.`);
      return;
    }

    clearWarning();
    const currentComparable = typeof value === 'number' ? roundValue(value) : value;
    if (rounded !== currentComparable) {
      onCommit(rounded);
    }
  };

  const showPreview = !locked && focused && hasMathExpression(draft);
  const previewVal = showPreview ? evaluateMathExpression(draft) : null;

  return (
    <span className="relative inline-flex items-center w-full">
      <input
        type="text"
        inputMode="decimal"
        disabled={disabled}
        readOnly={locked}
        aria-readonly={locked || undefined}
        aria-invalid={warningMsg ? true : undefined}
        {...excelCellAttrs(excelCell)}
        value={focused && !locked ? draft : externalStr}
        placeholder={placeholder}
        title={
          locked
            ? '편집 잠금을 해제하면 수정할 수 있습니다.'
            : warningMsg ||
              title ||
              (integer
                ? '정수 또는 수식 직접 입력 (예: 20+4)'
                : `숫자(소수점 ${decimals}자리) 또는 수식 직접 입력 (예: 25.4/16, 42+0.05)`)
        }
        onClick={() => {
          if (locked) {
            onLockedClick?.();
          }
        }}
        onFocus={(e) => {
          if (locked) return;
          cancelledRef.current = false;
          dirtyRef.current = false;
          initialValueRef.current = value;
          setDraft(externalStr);
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          if (locked) {
            onLockedClick?.();
            return;
          }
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
          clearWarning();

          if (nextText.trim() === '' && allowEmpty) {
            onCommit('');
            return;
          }

          // Live update only when plain number is strictly inside [min, max] (prevents silent clamping on 0/-5/99999)
          if (!hasMathExpression(nextText)) {
            const cleaned = nextText.trim().replace(/,/g, '');
            const plain = Number(cleaned);
            if (
              cleaned !== '' &&
              cleaned !== '-' &&
              cleaned !== '+' &&
              !cleaned.endsWith('.') &&
              Number.isFinite(plain)
            ) {
              const rounded = roundValue(plain);
              const withinMin = min === undefined || rounded >= min;
              const withinMax = max === undefined || rounded <= max;
              if (withinMin && withinMax && onLiveChange) {
                onLiveChange(rounded);
              }
            }
          }
        }}
        onBlur={() => {
          setFocused(false);
          if (locked || cancelledRef.current) {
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
          if (locked) {
            if (
              e.key.length === 1 ||
              e.key === 'Backspace' ||
              e.key === 'Delete' ||
              e.key === 'Enter'
            ) {
              e.preventDefault();
              onLockedClick?.();
            }
            return;
          }
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            cancelledRef.current = true;
            dirtyRef.current = false;
            clearWarning();
            restoreInitialValue();
            setFocused(false);
            e.currentTarget.blur();
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const parsedDraft = evaluateMathExpression(draft);
            const fallbackVal = typeof value === 'number' && Number.isFinite(value) ? value : 0;
            const current = parsedDraft !== null && Number.isFinite(parsedDraft) ? parsedDraft : fallbackVal;
            const delta = e.key === 'ArrowUp' ? step : -step;
            const rawNext = roundValue(current + delta);
            if (!Number.isFinite(rawNext)) {
              triggerWarning('수식을 계산할 수 없습니다.');
              return;
            }
            if (min !== undefined && rawNext < min) {
              triggerWarning(`${min} 이상 입력해 주세요.`);
              return;
            }
            if (max !== undefined && rawNext > max) {
              triggerWarning(`${max} 이하로 입력해 주세요.`);
              return;
            }
            const stepped = clampAndRound(rawNext);
            initialValueRef.current = stepped;
            dirtyRef.current = false;
            clearWarning();
            setDraft(formatNum(stepped));
            onCommit(stepped);
          }
        }}
        className={`${className}${
          locked ? ' cursor-pointer' : ''
        }${
          warningMsg ? ' ring-2 ring-inset ring-rose-500 bg-rose-50/70 dark:bg-rose-950/40' : ''
        }`}
      />
      {showPreview && previewVal !== null && (
        <span className="pointer-events-none absolute -top-6 right-0 z-30 px-1.5 py-0.5 rounded bg-slate-900 dark:bg-blue-600 text-white text-[11px] font-mono-num font-semibold shadow-md whitespace-nowrap">
          = {formatNum(roundValue(previewVal))}
        </span>
      )}
      {warningMsg && (
        <span
          role="alert"
          className="pointer-events-none absolute -top-7 right-0 z-40 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[11px] font-semibold shadow-lg whitespace-nowrap"
        >
          {warningMsg}
        </span>
      )}
    </span>
  );
};
