import React, { useEffect, useRef, useState } from 'react';
import { Lock, X } from 'lucide-react';

interface PasswordModalProps {
  isOpen: boolean;
  expectedPassword: string;
  actionDescription?: string;
  onSuccess: () => void;
  onClose: () => void;
}

export const PasswordModal: React.FC<PasswordModalProps> = ({
  isOpen,
  expectedPassword,
  actionDescription,
  onSuccess,
  onClose,
}) => {
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setInput('');
      setError('');
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (input === expectedPassword) {
      onSuccess();
      onClose();
    } else {
      setError('비밀번호가 일치하지 않습니다.');
      setInput('');
      inputRef.current?.focus();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="비밀번호 인증"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                입력 권한 비밀번호 확인
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {actionDescription || '데이터 입력 및 수정을 위해 비밀번호를 입력하세요.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div>
          <input
            ref={inputRef}
            type="password"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setError('');
            }}
            placeholder="비밀번호 입력 (초기값: 0000)"
            className="w-full px-3 py-2.5 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
          {error && <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5">{error}</p>}
          <p className="text-[11px] text-slate-400 mt-1.5">
            초기 비밀번호는 0000이며, SET &gt; 비밀번호에서 변경할 수 있습니다.
          </p>
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
          >
            취소
          </button>
          <button
            type="submit"
            style={{ backgroundColor: 'var(--agear-accent)' }}
            className="px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
          >
            확인
          </button>
        </div>
      </form>
    </div>
  );
};
