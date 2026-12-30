import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { isPermissionDeniedError, loadFirebaseAppletConfig } from './firestoreAdmin.ts';

test('loadFirebaseAppletConfig rejects missing files and remix placeholders', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-cfg-test-'));
  try {
    assert.equal(loadFirebaseAppletConfig(path.join(dir, 'missing.json')), null);

    const placeholderPath = path.join(dir, 'placeholder.json');
    fs.writeFileSync(
      placeholderPath,
      JSON.stringify({ projectId: 'remixed-project-id', firestoreDatabaseId: 'remixed-firestore-database-id' }),
    );
    assert.equal(loadFirebaseAppletConfig(placeholderPath), null);

    const validPath = path.join(dir, 'valid.json');
    fs.writeFileSync(
      validPath,
      JSON.stringify({ projectId: 'my-real-proj', firestoreDatabaseId: 'custom-db' }),
    );
    assert.deepEqual(loadFirebaseAppletConfig(validPath), {
      projectId: 'my-real-proj',
      firestoreDatabaseId: 'custom-db',
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('isPermissionDeniedError detects gRPC code 7 and PERMISSION_DENIED strings', () => {
  assert.equal(isPermissionDeniedError({ code: 7 }), true);
  assert.equal(isPermissionDeniedError({ code: 'PERMISSION_DENIED' }), true);
  assert.equal(isPermissionDeniedError(new Error('7 PERMISSION_DENIED: Missing permissions')), true);
  assert.equal(isPermissionDeniedError(new Error('network timeout')), false);
});
