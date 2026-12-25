import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Clipboard, Image as ImageIcon, Layers, RotateCcw, Upload, X } from 'lucide-react';
import { ShapeAsset } from '../types/gear';
import { resizeImageSource } from '../utils/imageUtils';

interface ImageInputModalProps {
  isOpen: boolean;
  sourceMenuLabel: string;
  shapes: ShapeAsset[];
  preferPng?: boolean;
  maxWidth?: number;
  maxHeight?: number;
  onClose: () => void;
  onSelectNewImage: (resized: {
    dataUrl: string;
    width: number;
    height: number;
    name: string;
  }) => void | Promise<void>;
  onSelectExistingShape: (shape: ShapeAsset) => void | Promise<void>;
}

interface StagedImage {
  file: File | Blob;
  objectUrl: string;
  origWidth: number;
  origHeight: number;
}

function readImageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width || 0,
        height: img.naturalHeight || img.height || 0,
      });
    };
    img.onerror = () => reject(new Error('올바른 이미지 파일이 아닙니다.'));
    img.src = url;
  });
}

export const ImageInputModal: React.FC<ImageInputModalProps> = ({
  isOpen,
  sourceMenuLabel,
  shapes,
  preferPng = false,
  maxWidth = 880,
  maxHeight = 660,
  onClose,
  onSelectNewImage,
  onSelectExistingShape,
}) => {
  const [tab, setTab] = useState<'upload' | 'library'>('upload');
  const [imageName, setImageName] = useState('');
  const [staged, setStaged] = useState<StagedImage | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [processing, setProcessing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stagedUrlRef = useRef<string | null>(null);

  const clearStaged = useCallback(() => {
    if (stagedUrlRef.current) {
      URL.revokeObjectURL(stagedUrlRef.current);
      stagedUrlRef.current = null;
    }
    setStaged(null);
  }, []);

  const stageFile = useCallback(async (file: File | Blob, defaultName: string) => {
    const objectUrl = URL.createObjectURL(file);
    try {
      setErrorMsg('');
      const dims = await readImageDimensions(objectUrl);
      if (stagedUrlRef.current) {
        URL.revokeObjectURL(stagedUrlRef.current);
      }
      stagedUrlRef.current = objectUrl;
      setStaged({
        file,
        objectUrl,
        origWidth: dims.width,
        origHeight: dims.height,
      });
      setImageName((prev) => (prev.trim() ? prev : defaultName));
      setTab('upload');
    } catch (err) {
      URL.revokeObjectURL(objectUrl);
      setErrorMsg(err instanceof Error ? err.message : '이미지를 불러오지 못했습니다.');
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      clearStaged();
      setImageName('');
      setErrorMsg('');
      setProcessing(false);
      setTab('upload');
      return;
    }

    const handlePaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          e.preventDefault();
          const file = item.getAsFile();
          if (file) {
            await stageFile(file, '붙여넣기 이미지');
          }
          return;
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isOpen, clearStaged, stageFile]);

  useEffect(() => {
    return () => {
      if (stagedUrlRef.current) {
        URL.revokeObjectURL(stagedUrlRef.current);
        stagedUrlRef.current = null;
      }
    };
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await stageFile(file, file.name.replace(/\.[^.]+$/, ''));
    e.target.value = '';
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      await stageFile(file, file.name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleClipboardReadClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      setErrorMsg('브라우저에서 직접 붙여넣기 버튼을 지원하지 않습니다. Ctrl+V를 눌러 붙여넣기 하세요.');
      return;
    }
    try {
      setErrorMsg('');
      const clipboardItems = await navigator.clipboard.read();
      for (const item of clipboardItems) {
        const imageType = item.types.find((t) => t.startsWith('image/'));
        if (imageType) {
          const blob = await item.getType(imageType);
          await stageFile(blob, '붙여넣기 이미지');
          return;
        }
      }
      setErrorMsg('클립보드에 이미지가 없습니다. 이미지를 복사한 뒤 다시 시도하세요.');
    } catch {
      setErrorMsg('클립보드 접근 권한이 없습니다. 팝업 화면에서 Ctrl+V로 바로 붙여넣기 할 수 있습니다.');
    }
  };

  const handleApplyAndResizeSave = async () => {
    if (!staged || processing) return;
    try {
      setProcessing(true);
      setErrorMsg('');
      const resized = await resizeImageSource(staged.file, maxWidth, maxHeight, preferPng);
      await onSelectNewImage({
        dataUrl: resized.dataUrl,
        width: resized.width,
        height: resized.height,
        name: imageName.trim() || `${sourceMenuLabel} 이미지`,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '이미지 리사이징 및 저장에 실패했습니다.');
    } finally {
      setProcessing(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="이미지 입력 팝업"
    >
      <div className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              이미지 입력 및 형상 선택
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              1) Ctrl+V 붙여넣기 또는 파일 선택 → 2) &apos;적용&apos; 클릭 시 리사이징 후 설정 &gt; 형상에 저장 ({sourceMenuLabel})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center gap-1 px-5 pt-3 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setTab('upload')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              tab === 'upload'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Clipboard className="w-3.5 h-3.5" />
            <span>붙여넣기 / 파일 입력</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('library')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              tab === 'library'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>형상에서 불러오기 ({shapes.length})</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 max-h-[68vh] overflow-y-auto">
          {tab === 'upload' ? (
            <div className="space-y-4">
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-lg p-6 text-center hover:border-blue-500 dark:hover:border-blue-400 transition-colors cursor-pointer bg-slate-50/60 dark:bg-slate-950/50"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                {staged ? (
                  <div className="space-y-2.5">
                    <img
                      src={staged.objectUrl}
                      alt="붙여넣은 원본 이미지 미리보기"
                      className="max-h-56 mx-auto rounded border border-slate-200 dark:border-slate-700 object-contain bg-white"
                    />
                    <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
                      <span className="font-mono text-slate-600 dark:text-slate-300">
                        붙여넣기 완료 (원본 {staged.origWidth} × {staged.origHeight} px)
                      </span>
                      <span className="text-slate-400">·</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          clearStaged();
                          setErrorMsg('');
                        }}
                        className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600 font-medium cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>지우기</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="py-4 space-y-3">
                    <Upload className="w-8 h-8 mx-auto text-slate-400" />
                    <div className="space-y-1">
                      <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                        클릭하여 이미지 선택 또는 화면 캡처 후 Ctrl+V 붙여넣기
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        먼저 원본 이미지를 붙여넣은 뒤, 아래 &apos;적용&apos; 버튼을 누르면 브라우저 크기에 맞게 리사이징되어 저장됩니다.
                      </p>
                    </div>
                    <div>
                      <button
                        type="button"
                        onClick={handleClipboardReadClick}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Clipboard className="w-3.5 h-3.5" />
                        <span>클립보드에서 붙여넣기</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {processing && (
                <div className="text-xs text-blue-600 dark:text-blue-400 font-medium">
                  브라우저 규격에 맞게 이미지 리사이징 및 형상 저장 중...
                </div>
              )}

              {errorMsg && (
                <div className="text-xs text-rose-600 dark:text-rose-400 font-medium">{errorMsg}</div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  형상 저장 이름
                </label>
                <input
                  type="text"
                  value={imageName}
                  onChange={(e) => setImageName(e.target.value)}
                  placeholder="예: 인볼루트 치형 단면도"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={processing}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50"
                >
                  취소
                </button>
                <button
                  type="button"
                  disabled={!staged || processing}
                  onClick={() => void handleApplyAndResizeSave()}
                  style={{ backgroundColor: staged ? 'var(--agear-accent)' : undefined }}
                  className="px-4 py-2 text-xs font-semibold text-white rounded-md disabled:opacity-40 disabled:bg-slate-400 cursor-pointer"
                >
                  {processing ? '리사이징 저장 중...' : '적용 (리사이징 · 형상 저장)'}
                </button>
              </div>
            </div>
          ) : (
            <div>
              {shapes.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <ImageIcon className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
                    저장된 형상 이미지가 없습니다.
                  </p>
                  <p className="text-xs text-slate-400">
                    붙여넣기 / 파일 입력 탭에서 이미지를 붙여넣고 적용하면 이곳에 자동 저장됩니다.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5">
                  {shapes.map((shape) => (
                    <button
                      key={shape.id}
                      type="button"
                      onClick={() => {
                        onSelectExistingShape(shape);
                        onClose();
                      }}
                      className="text-left border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden hover:border-blue-500 transition-colors bg-white dark:bg-slate-950 cursor-pointer group"
                    >
                      <div className="h-24 bg-slate-100 dark:bg-slate-900 flex items-center justify-center p-1.5">
                        <img
                          src={shape.dataUrl}
                          alt={shape.name}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                      <div className="p-1.5 border-t border-slate-100 dark:border-slate-800">
                        <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate group-hover:text-blue-600">
                          {shape.name}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5 truncate">
                          {shape.width}×{shape.height} · {shape.sourceMenu}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
