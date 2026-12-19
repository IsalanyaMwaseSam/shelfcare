export interface PreprocessedImageResult {
  dataUrl: string;
  width: number;
  height: number;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image for OCR preprocessing.'));
    img.src = src;
  });
}

/**
 * Clean a phone camera photo for Tesseract OCR:
 * - Optional 90-degree step rotation
 * - Scale longest edge to ~1800px so small handwriting / thermal ink is crisp
 * - Convert to grayscale luminance & stretch local contrast
 * - Gently suppress notebook rules, shadows, and paper grain while preserving dark ink
 */
export async function preprocessImageForOcr(
  fileOrDataUrl: File | string,
  rotationDeg = 0
): Promise<PreprocessedImageResult> {
  const isBlobInput = typeof fileOrDataUrl !== 'string';
  const srcUrl = isBlobInput ? URL.createObjectURL(fileOrDataUrl) : fileOrDataUrl;

  try {
    const img = await loadHtmlImage(srcUrl);
    const rot = ((rotationDeg % 360) + 360) % 360;
    const swapped = rot === 90 || rot === 270;

    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    const maxEdge = 1800;
    const scale = Math.min(2, maxEdge / Math.max(naturalW, naturalH, 1));

    const drawW = Math.max(1, Math.round(naturalW * scale));
    const drawH = Math.max(1, Math.round(naturalH * scale));
    const outW = swapped ? drawH : drawW;
    const outH = swapped ? drawW : drawH;

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outW, outH);

    ctx.save();
    ctx.translate(outW / 2, outH / 2);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    const imageData = ctx.getImageData(0, 0, outW, outH);
    const data = imageData.data;
    const totalPixels = outW * outH;
    const gray = new Uint8ClampedArray(totalPixels);

    // Grayscale conversion + 2%/98% luminance histogram for robust contrast stretch
    const hist = new Uint32Array(256);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      gray[p] = lum;
      hist[lum]++;
    }

    const lowTarget = Math.floor(totalPixels * 0.02);
    const highTarget = Math.floor(totalPixels * 0.98);
    let cumulative = 0;
    let minLum = 0;
    let maxLum = 255;

    for (let l = 0; l < 256; l++) {
      cumulative += hist[l];
      if (cumulative <= lowTarget) minLum = l;
      if (cumulative >= highTarget) {
        maxLum = l;
        break;
      }
    }

    const range = Math.max(24, maxLum - minLum);

    // Build integral image for fast local mean (adaptive background suppression)
    const integral = new Float64Array((outW + 1) * (outH + 1));
    const stretched = new Uint8ClampedArray(totalPixels);
    for (let y = 0; y < outH; y++) {
      let rowSum = 0;
      const rowOffset = y * outW;
      const intRow = (y + 1) * (outW + 1);
      const intPrev = y * (outW + 1);
      for (let x = 0; x < outW; x++) {
        const s = Math.max(0, Math.min(255, Math.round(((gray[rowOffset + x] - minLum) / range) * 255)));
        stretched[rowOffset + x] = s;
        rowSum += s;
        integral[intRow + x + 1] = integral[intPrev + x + 1] + rowSum;
      }
    }

    // Half-window ~2% of shortest edge (clamped 12..32px) cleanly isolates local paper brightness
    const radius = Math.max(12, Math.min(32, Math.round(Math.min(outW, outH) * 0.02)));

    for (let y = 0; y < outH; y++) {
      const y1 = Math.max(0, y - radius);
      const y2 = Math.min(outH - 1, y + radius);
      const intY1 = y1 * (outW + 1);
      const intY2 = (y2 + 1) * (outW + 1);

      for (let x = 0; x < outW; x++) {
        const x1 = Math.max(0, x - radius);
        const x2 = Math.min(outW - 1, x + radius);
        const count = (x2 - x1 + 1) * (y2 - y1 + 1);
        const localSum =
          integral[intY2 + x2 + 1] -
          integral[intY1 + x2 + 1] -
          integral[intY2 + x1] +
          integral[intY1 + x1];
        const localMean = localSum / count;

        const idx = y * outW + x;
        const val = stretched[idx];
        const p = idx * 4;

        // Ink pixels sit noticeably darker than local paper background; fade faint lines & shadows to white
        let outVal: number;
        if (val < localMean * 0.86) {
          outVal = Math.max(0, Math.min(120, Math.round(val * 0.55)));
        } else if (val < localMean * 0.94) {
          outVal = Math.min(255, Math.round(val + (255 - val) * 0.45));
        } else {
          outVal = 255;
        }

        data[p] = outVal;
        data[p + 1] = outVal;
        data[p + 2] = outVal;
        data[p + 3] = 255;
      }
    }

    ctx.putImageData(imageData, 0, 0);
    return {
      dataUrl: canvas.toDataURL('image/png'),
      width: outW,
      height: outH,
    };
  } finally {
    if (isBlobInput) {
      URL.revokeObjectURL(srcUrl);
    }
  }
}
