const MAX_IMAGE_DIM = 1280;
const TARGET_MAX_BYTES = 600 * 1024;
const MAX_RAW_FILE_BYTES = 25 * 1024 * 1024;
const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif|bmp|avif|jfif|heic|heif)$/i;

export interface UploadedMediaResult {
  mediaId: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
}

function estimateDataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return dataUrl.length;
  return Math.floor(((dataUrl.length - comma - 1) * 3) / 4);
}

function isCandidateImageFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase().trim();
  if (mime.startsWith('image/')) return true;
  if (IMAGE_EXT_REGEX.test(file.name || '')) return true;
  return mime === '' || mime === 'application/octet-stream';
}

function detectSupportedMagicMime(bytes: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file bytes.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read file bytes.'));
    reader.readAsDataURL(file);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const el = new Image();
    el.decoding = 'async';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Image element decode failed.'));
    el.src = src;
  });
}

function canvasEncodeUnderLimit(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
): string {
  const safeW = Math.max(1, srcWidth || 1);
  const safeH = Math.max(1, srcHeight || 1);
  const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(safeW, safeH));
  const width = Math.max(1, Math.round(safeW * scale));
  const height = Math.max(1, Math.round(safeH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas unavailable for image compression.');
  }
  ctx.drawImage(source, 0, 0, width, height);

  const qualities = [0.86, 0.76, 0.66, 0.54, 0.44];
  for (const q of qualities) {
    const webp = canvas.toDataURL('image/webp', q);
    if (webp.startsWith('data:image/webp') && estimateDataUrlBytes(webp) <= TARGET_MAX_BYTES) {
      return webp;
    }
    const jpeg = canvas.toDataURL('image/jpeg', q);
    if (jpeg.startsWith('data:image/jpeg') && estimateDataUrlBytes(jpeg) <= TARGET_MAX_BYTES) {
      return jpeg;
    }
  }

  // Fallback progressive downscale for very dense images
  const steps = [0.7, 0.5, 0.35];
  for (const factor of steps) {
    const shrinkCanvas = document.createElement('canvas');
    shrinkCanvas.width = Math.max(1, Math.round(width * factor));
    shrinkCanvas.height = Math.max(1, Math.round(height * factor));
    const shrinkCtx = shrinkCanvas.getContext('2d');
    if (!shrinkCtx) continue;
    shrinkCtx.drawImage(source, 0, 0, shrinkCanvas.width, shrinkCanvas.height);
    const candidate = shrinkCanvas.toDataURL('image/jpeg', 0.62);
    if (candidate.startsWith('data:image/jpeg') && estimateDataUrlBytes(candidate) <= TARGET_MAX_BYTES) {
      return candidate;
    }
  }

  throw new Error('Image is still too large after compression. Try a smaller photo.');
}

async function decodeAndCompress(file: File): Promise<string> {
  // Attempt 1: createImageBitmap (handles EXIF orientation & large PNG/JPEG best)
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        return canvasEncodeUnderLimit(bitmap, bitmap.width, bitmap.height);
      } finally {
        bitmap.close?.();
      }
    } catch {
      // fall through to FileReader + HTMLImageElement
    }
  }

  // Attempt 2: FileReader data URL -> HTMLImageElement (bypasses blob URL iframe quirks)
  let rawDataUrl: string | null = null;
  try {
    rawDataUrl = await readFileAsDataUrl(file);
    const img = await loadHtmlImage(rawDataUrl);
    return canvasEncodeUnderLimit(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
  } catch {
    // fall through to object URL
  }

  // Attempt 3: Object URL -> HTMLImageElement
  let objectUrl: string | null = null;
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await loadHtmlImage(objectUrl);
    return canvasEncodeUnderLimit(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
  } catch {
    // fall through to raw pass-through if already JPEG/PNG/WebP under limit
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }

  // Attempt 4: If the raw file is already JPEG/PNG/WebP and within size limit, upload directly
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const detectedMime = detectSupportedMagicMime(head);
  if (detectedMime && file.size <= TARGET_MAX_BYTES) {
    const dataUrl = rawDataUrl ?? (await readFileAsDataUrl(file));
    const comma = dataUrl.indexOf(',');
    if (comma !== -1) {
      return `data:${detectedMime};base64,${dataUrl.slice(comma + 1)}`;
    }
  }

  if (detectedMime && file.size > TARGET_MAX_BYTES) {
    throw new Error('This photo could not be resized in your browser. Try a photo under 600 KB or another JPEG/PNG.');
  }
  throw new Error('Could not decode that image format. Try saving it as a standard JPG, PNG, or WebP photo.');
}

/**
 * Generates a safe data-URL preview if blob object URLs are blocked or flaky.
 */
export async function readFilePreviewUrl(file: File): Promise<string> {
  return readFileAsDataUrl(file);
}

/**
 * Resizes and compresses a user-selected image on an offscreen canvas
 * so uploads stay fast, crisp, and under the server's 650 KB limit.
 */
export async function compressImageFileToDataUrl(file: File): Promise<string> {
  if (!file || file.size === 0) {
    throw new Error('That file appears to be empty. Choose another photo.');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('That file is over 25 MB. Choose a smaller photo.');
  }
  if (!isCandidateImageFile(file)) {
    throw new Error('Choose a valid image file (JPG, PNG, WebP, GIF, BMP, or AVIF).');
  }
  return decodeAndCompress(file);
}

export async function uploadCommunityImage(file: File): Promise<UploadedMediaResult> {
  const dataUrl = await compressImageFileToDataUrl(file);
  const res = await fetch('/api/media', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ dataUrl }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
  } & Partial<UploadedMediaResult>;
  if (!res.ok || !data.url || !data.mediaId) {
    throw new Error(data.error || `Upload failed (${res.status}).`);
  }
  return {
    mediaId: data.mediaId,
    url: data.url,
    mimeType: data.mimeType || 'image/jpeg',
    sizeBytes: data.sizeBytes || 0,
  };
}
