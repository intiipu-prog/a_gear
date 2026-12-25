import React from 'react';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { PartIOInfo, PartIORole } from '../types/gear';
import { createPartIOInfoFromRole, getPartIORole } from '../utils/gearPartHelpers';

interface PartIOFormFieldsProps {
  value: PartIOInfo;
  onChange: (next: PartIOInfo) => void;
  compact?: boolean;
}

/**
 * Simple 2-choice selector: 인풋 (Input) / 아웃풋 (Output)
 * Clicking the active button again clears the selection.
 */
export const PartIOFormFields: React.FC<PartIOFormFieldsProps> = ({
  value,
  onChange,
  compact = false,
}) => {
  const role = getPartIORole(value);

  const toggleRole = (nextRole: PartIORole) => {
    if (role === nextRole) {
      onChange({});
    } else {
      onChange({ role: nextRole });
    }
  };

  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        onClick={() => toggleRole('INPUT')}
        className={`flex items-center justify-center gap-1.5 rounded-lg border font-semibold transition-colors cursor-pointer ${
          compact ? 'py-2 px-3 text-xs' : 'py-2.5 px-3.5 text-xs'
        } ${
          role === 'INPUT'
            ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
            : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-sky-400 hover:text-sky-700 dark:hover:text-sky-300'
        }`}
      >
        <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
        <span>인풋</span>
      </button>

      <button
        type="button"
        onClick={() => toggleRole('OUTPUT')}
        className={`flex items-center justify-center gap-1.5 rounded-lg border font-semibold transition-colors cursor-pointer ${
          compact ? 'py-2 px-3 text-xs' : 'py-2.5 px-3.5 text-xs'
        } ${
          role === 'OUTPUT'
            ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
            : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400 hover:text-amber-700 dark:hover:text-amber-300'
        }`}
      >
        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
        <span>아웃풋</span>
      </button>
    </div>
  );
};

/**
 * Inline 2-choice segmented toggle directly inside 부품 종합 table & mobile cards.
 */
export const PartIOCompactCell: React.FC<{
  ioInfo?: PartIOInfo;
  onChange: (next: PartIOInfo | undefined) => void;
}> = ({ ioInfo, onChange }) => {
  const role = getPartIORole(ioInfo);

  const handleSelect = (nextRole: PartIORole) => {
    const resolved = role === nextRole ? null : nextRole;
    onChange(createPartIOInfoFromRole(resolved));
  };

  return (
    <div
      className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5 gap-0.5"
      role="group"
      aria-label="인풋 아웃풋 선택"
    >
      <button
        type="button"
        onClick={() => handleSelect('INPUT')}
        title={role === 'INPUT' ? '인풋 선택됨 (다시 클릭하면 해제)' : '인풋으로 선택'}
        className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
          role === 'INPUT'
            ? 'bg-sky-600 text-white shadow-xs'
            : 'text-slate-500 dark:text-slate-400 hover:text-sky-700 dark:hover:text-sky-300 hover:bg-white dark:hover:bg-slate-900'
        }`}
      >
        <ArrowDownLeft className="w-3 h-3 shrink-0" />
        <span>인풋</span>
      </button>
      <button
        type="button"
        onClick={() => handleSelect('OUTPUT')}
        title={role === 'OUTPUT' ? '아웃풋 선택됨 (다시 클릭하면 해제)' : '아웃풋으로 선택'}
        className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
          role === 'OUTPUT'
            ? 'bg-amber-600 text-white shadow-xs'
            : 'text-slate-500 dark:text-slate-400 hover:text-amber-700 dark:hover:text-amber-300 hover:bg-white dark:hover:bg-slate-900'
        }`}
      >
        <ArrowUpRight className="w-3 h-3 shrink-0" />
        <span>아웃풋</span>
      </button>
    </div>
  );
};

/**
 * Compact inline 2-choice selector in the 기어 설계 part bar.
 */
export const PartIOInlineBanner: React.FC<{
  ioInfo?: PartIOInfo;
  onChange: (next: PartIOInfo | undefined) => void;
}> = ({ ioInfo, onChange }) => {
  return (
    <div className="flex items-center gap-1.5 text-[11px]">
      <span className="text-[10.5px] font-semibold text-slate-400 dark:text-slate-500 whitespace-nowrap">
        I/O
      </span>
      <PartIOCompactCell ioInfo={ioInfo} onChange={onChange} />
    </div>
  );
};
