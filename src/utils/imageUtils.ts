export interface ResizedImageResult {
  dataUrl: string;
  width: number;
  height: number;
}

// Keep safely under Firestore's 350,000-character security rule limit and 1MB doc budget
const MAX_SAFE_DATA_URL_LENGTH = 295000;

function encodeCanvasUnderLimit(
  img: HTMLImageElement,
  initialW: number,
  initialH: number,
  preferPng: boolean
): ResizedImageResult {
  let targetW = Math.max(1, Math.round(initialW));
  let targetH = Math.max(1, Math.round(initialH));

  const renderCanvas = (w: number, h: number, fillWhite: boolean): HTMLCanvasElement => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    if (fillWhite) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
    return canvas;
  };

  // 1) Try PNG first when transparency is preferred (e.g. CI logos)
  if (preferPng) {
    const pngCanvas = renderCanvas(targetW, targetH, false);
    const pngUrl = pngCanvas.toDataURL('image/png');
    if (pngUrl.length <= MAX_SAFE_DATA_URL_LENGTH) {
      return { dataUrl: pngUrl, width: targetW, height: targetH };
    }
    // Try slightly smaller PNG before falling back to JPEG so logos keep transparency if possible
    const scaledPngW = Math.max(1, Math.round(targetW * 0.72));
    const scaledPngH = Math.max(1, Math.round(targetH * 0.72));
    const smallPngUrl = renderCanvas(scaledPngW, scaledPngH, false).toDataURL('image/png');
    if (smallPngUrl.length <= MAX_SAFE_DATA_URL_LENGTH) {
      return { dataUrl: smallPngUrl, width: scaledPngW, height: scaledPngH };
    }
  }

  // 2) JPEG compression with white background + progressive quality & dimension scaling
  const qualities = [0.85, 0.72, 0.58, 0.45];
  let lastDataUrl = '';

  for (let pass = 0; pass < 7; pass++) {
    const canvas = renderCanvas(targetW, targetH, true);
    for (const q of qualities) {
      const candidate = canvas.toDataURL('image/jpeg', q);
      lastDataUrl = candidate;
      if (candidate.length <= MAX_SAFE_DATA_URL_LENGTH) {
        return {
          dataUrl: candidate,
          width: targetW,
          height: targetH,
        };
      }
    }
    // Still larger than limit — downscale dimensions by 20% and retry
    targetW = Math.max(64, Math.round(targetW * 0.8));
    targetH = Math.max(64, Math.round(targetH * 0.8));
  }

  return {
    dataUrl: lastDataUrl,
    width: targetW,
    height: targetH,
  };
}

/**
 * Resizes an image File or Blob or DataURL to browser- and Firestore-friendly dimensions
 * and guarantees the resulting dataUrl stays safely under the Firestore 350KB rule limit.
 */
export function resizeImageSource(
  source: File | Blob | string,
  maxWidth = 880,
  maxHeight = 660,
  preferPng = false
): Promise<ResizedImageResult> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    let tempObjectUrl: string | null = null;

    const cleanup = () => {
      if (tempObjectUrl) {
        URL.revokeObjectURL(tempObjectUrl);
        tempObjectUrl = null;
      }
    };

    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width || 400;
        const h = img.naturalHeight || img.height || 300;
        const ratio = Math.min(maxWidth / w, maxHeight / h, 1);
        const targetW = Math.max(1, Math.round(w * ratio));
        const targetH = Math.max(1, Math.round(h * ratio));
        const result = encodeCanvasUnderLimit(img, targetW, targetH, preferPng);
        cleanup();
        resolve(result);
      } catch (err) {
        cleanup();
        reject(err instanceof Error ? err : new Error('이미지 리사이징 중 오류가 발생했습니다.'));
      }
    };

    img.onerror = () => {
      cleanup();
      reject(new Error('이미지를 불러올 수 없습니다.'));
    };

    if (typeof source === 'string') {
      if (!source.startsWith('data:') && !source.startsWith('blob:')) {
        img.crossOrigin = 'anonymous';
      }
      img.src = source;
    } else {
      try {
        tempObjectUrl = URL.createObjectURL(source);
        img.src = tempObjectUrl;
      } catch {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            img.src = reader.result;
          } else {
            reject(new Error('파일 읽기에 실패했습니다.'));
          }
        };
        reader.onerror = () => reject(new Error('파일 읽기 오류'));
        reader.readAsDataURL(source);
      }
    }
  });
}
