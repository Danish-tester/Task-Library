import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getDataDir } from './accessStore.ts';

export const MAX_MEDIA_BYTES = 650 * 1024; // 650 KB max per compressed image
const MEDIA_ID_REGEX = /^m_[a-f0-9]{16}\.(jpg|png|webp)$/;

export type AllowedImageExt = 'jpg' | 'png' | 'webp';

export interface DetectedImage {
  ext: AllowedImageExt;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
}

export function detectImageMagicBytes(buf: Buffer): DetectedImage | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mimeType: 'image/png' };
  }
  // WebP: RIFF .... WEBP
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { ext: 'webp', mimeType: 'image/webp' };
  }
  return null;
}

export function validateLocalMediaUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  const match = trimmed.match(/^\/api\/media\/(m_[a-f0-9]{16}\.(jpg|png|webp))$/);
  return match ? `/api/media/${match[1]}` : undefined;
}

export class MediaStore {
  private readonly dirPath: string;

  constructor(customDir?: string) {
    this.dirPath = customDir ?? path.join(getDataDir(), 'uploads');
  }

  private ensureDir(): void {
    if (!fs.existsSync(this.dirPath)) {
      fs.mkdirSync(this.dirPath, { recursive: true, mode: 0o700 });
    }
  }

  saveDataUrlImage(dataUrl: unknown):
    | { ok: true; mediaId: string; url: string; mimeType: string; sizeBytes: number }
    | { ok: false; status: number; error: string } {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return { ok: false, status: 400, error: 'Upload a valid JPEG, PNG, or WebP image.' };
    }
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) {
      return { ok: false, status: 400, error: 'Malformed image upload payload.' };
    }
    const header = dataUrl.slice(0, commaIdx);
    if (!header.includes(';base64')) {
      return { ok: false, status: 400, error: 'Image must be base64-encoded.' };
    }
    const b64 = dataUrl.slice(commaIdx + 1);
    if (b64.length > Math.ceil((MAX_MEDIA_BYTES * 4) / 3) + 16) {
      return { ok: false, status: 413, error: 'Image is too large (max 650 KB after compression).' };
    }
    let buf: Buffer;
    try {
      buf = Buffer.from(b64, 'base64');
    } catch {
      return { ok: false, status: 400, error: 'Could not decode image data.' };
    }
    if (buf.length === 0 || buf.length > MAX_MEDIA_BYTES) {
      return { ok: false, status: 413, error: 'Image is too large (max 650 KB).' };
    }
    const detected = detectImageMagicBytes(buf);
    if (!detected) {
      return { ok: false, status: 415, error: 'Only JPEG, PNG, and WebP images are allowed.' };
    }
    this.ensureDir();
    const mediaId = `m_${crypto.randomBytes(8).toString('hex')}.${detected.ext}`;
    const fullPath = path.join(this.dirPath, mediaId);
    fs.writeFileSync(fullPath, buf, { mode: 0o600 });
    return {
      ok: true,
      mediaId,
      url: `/api/media/${mediaId}`,
      mimeType: detected.mimeType,
      sizeBytes: buf.length,
    };
  }

  readImage(mediaId: string): { buffer: Buffer; mimeType: string } | null {
    if (!MEDIA_ID_REGEX.test(mediaId)) return null;
    const fullPath = path.join(this.dirPath, mediaId);
    const resolved = path.resolve(fullPath);
    if (!resolved.startsWith(path.resolve(this.dirPath) + path.sep)) return null;
    if (!fs.existsSync(resolved)) return null;
    const buffer = fs.readFileSync(resolved);
    const ext = path.extname(mediaId).slice(1);
    const mimeType =
      ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    return { buffer, mimeType };
  }

  deleteImage(mediaUrl: string | undefined | null): boolean {
    const safeUrl = validateLocalMediaUrl(mediaUrl);
    if (!safeUrl) return false;
    const mediaId = safeUrl.replace('/api/media/', '');
    if (!MEDIA_ID_REGEX.test(mediaId)) return false;
    const fullPath = path.join(this.dirPath, mediaId);
    const resolved = path.resolve(fullPath);
    if (!resolved.startsWith(path.resolve(this.dirPath) + path.sep)) return false;
    try {
      if (fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }
}
