import React, { useEffect, useRef, useState } from 'react';
import { Minimize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';

interface ToolDrawingExpandModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  specItems?: Array<{ label: string; value: string }>;
  children: React.ReactNode;
}

export const ToolDrawingExpandModal: React.FC<ToolDrawingExpandModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  specItems = [],
  children,
}) => {
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; baseX: number; baseY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    baseX: 0,
    baseY: 0,
  });

  useEffect(() => {
    if (!open) return;
    setZoom(1);
    setPan({ x: 0, y: 0 });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === '+' || e.key === '=') {
        setZoom((z) => Math.min(3.5, Math.round((z + 0.25) * 100) / 100));
      }
      if (e.key === '-') {
        setZoom((z) => Math.max(0.75, Math.round((z - 0.25) * 100) / 100));
      }
      if (e.key === '0') {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const adjustZoom = (delta: number) => {
    setZoom((prev) => {
      const next = Math.max(0.75, Math.min(3.5, Math.round((prev + delta) * 100) / 100));
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`${title} 확대 도면`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-[1320px] max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl p-3 sm:p-4 flex flex-col gap-2.5 min-h-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {title}
            </h3>
            {subtitle && (
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                {subtitle}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Zoom Controls */}
            <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg">
              <button
                type="button"
                onClick={() => adjustZoom(-0.25)}
                title="축소 (-)"
                className="p-1 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              {[1, 1.5, 2, 3].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setZoom(preset);
                    if (preset === 1) setPan({ x: 0, y: 0 });
                  }}
                  className={`px-1.5 py-0.5 text-[10.5px] font-mono tabular-nums font-semibold rounded transition-colors cursor-pointer ${
                    Math.abs(zoom - preset) < 0.05
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {Math.round(preset * 100)}%
                </button>
              ))}
              <button
                type="button"
                onClick={() => adjustZoom(0.25)}
                title="확대 (+)"
                className="p-1 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={resetView}
              title="화면 맞춤 (0)"
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>맞춤</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>닫기</span>
            </button>
          </div>
        </div>

        {/* Interactive Zoom & Pan Drawing Stage */}
        <div
          className={`relative flex-1 min-h-[340px] sm:min-h-[440px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 overflow-hidden flex items-center justify-center select-none ${
            zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
          }`}
          onWheel={(e) => {
            e.preventDefault();
            const step = e.deltaY < 0 ? 0.2 : -0.2;
            adjustZoom(step);
          }}
          onPointerDown={(e) => {
            if (zoom <= 1) return;
            dragRef.current = {
              active: true,
              startX: e.clientX,
              startY: e.clientY,
              baseX: pan.x,
              baseY: pan.y,
            };
            (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!dragRef.current.active) return;
            setPan({
              x: dragRef.current.baseX + (e.clientX - dragRef.current.startX),
              y: dragRef.current.baseY + (e.clientY - dragRef.current.startY),
            });
          }}
          onPointerUp={() => {
            dragRef.current.active = false;
          }}
          onDoubleClick={() => {
            if (zoom > 1) {
              resetView();
            } else {
              setZoom(1.75);
            }
          }}
        >
          <div
            className="w-full max-w-[1160px] p-3 transition-transform duration-75 will-change-transform"
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
          >
            {children}
          </div>

          <div className="pointer-events-none absolute bottom-2 right-2.5 px-2 py-0.5 rounded bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            배율 {Math.round(zoom * 100)}% · 마우스 휠 확대/축소 · 드래그 이동 · 더블클릭 토글
          </div>
        </div>

        {/* Bottom Dimensional Spec Strip */}
        {specItems.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 pt-0.5">
            {specItems.map((item) => (
              <div
                key={item.label}
                className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
              >
                <span className="text-[10.5px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {item.label}
                </span>
                <span className="text-[11px] font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                  {item.value}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
