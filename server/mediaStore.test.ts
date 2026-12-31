import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  MediaStore,
  detectImageMagicBytes,
  validateLocalMediaUrl,
} from './mediaStore.ts';

function withTempMediaStore(run: (store: MediaStore) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-media-'));
  try {
    run(new MediaStore(dir));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('detectImageMagicBytes accepts real JPEG/PNG/WebP headers and rejects fakes', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  assert.equal(detectImageMagicBytes(png)?.mimeType, 'image/png');

  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(detectImageMagicBytes(jpg)?.mimeType, 'image/jpeg');

  const webp = Buffer.from('RIFFxxxxWEBP', 'ascii');
  assert.equal(detectImageMagicBytes(webp)?.mimeType, 'image/webp');

  const fake = Buffer.from('<svg onload=alert(1)>', 'utf8');
  assert.equal(detectImageMagicBytes(fake), null);
});

test('MediaStore saves validated PNG, blocks SVG/traversal, and reads image back safely', () => {
  withTempMediaStore((store) => {
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    const saved = store.saveDataUrlImage(`data:image/png;base64,${pngBytes.toString('base64')}`);
    assert.equal(saved.ok, true);
    if (!saved.ok) return;

    assert.equal(validateLocalMediaUrl(saved.url), saved.url);
    assert.equal(validateLocalMediaUrl('https://evil.com/x.png'), undefined);
    assert.equal(validateLocalMediaUrl('/api/media/../secret.json'), undefined);

    const read = store.readImage(saved.mediaId);
    assert.ok(read);
    assert.equal(read?.mimeType, 'image/png');

    assert.equal(store.readImage('../package.json'), null);

    const svgReject = store.saveDataUrlImage(
      `data:image/svg+xml;base64,${Buffer.from('<svg></svg>').toString('base64')}`,
    );
    assert.equal(svgReject.ok, false);
  });
});
