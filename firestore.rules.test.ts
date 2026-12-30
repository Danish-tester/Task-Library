import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const rulesPath = path.resolve('firestore.rules');
const blueprintPath = path.resolve('firebase-blueprint.json');
const rules = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
  firestore: Record<string, unknown>;
};

test('firestore.rules uses rules_version 2 and default-deny catch-all', () => {
  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
});

test('every collection in firebase-blueprint.json has an explicit match block in firestore.rules', () => {
  const requiredSegments = [
    'match /users/{userId}',
    'match /private/{docId}',
    'match /xp_events/{eventId}',
    'match /seasons/{seasonId}',
    'match /leaderboard_snapshots/{memberId}',
    'match /universes/{universeId}',
    'match /members/{memberId}',
    'match /blocks/{blockId}',
    'match /reports/{reportId}',
    'match /admins/{adminUid}',
  ];
  assert.equal(Object.keys(blueprint.firestore).length, 10);
  for (const seg of requiredSegments) {
    assert.ok(rules.includes(seg), `Missing rule block for ${seg}`);
  }
});

test('Dirty Dozen invariants are enforced in firestore.rules', () => {
  // 1 & 12. System-only append-only XP ledger
  assert.match(rules, /match \/xp_events\/\{eventId\}[\s\S]*?allow create, update, delete: if false;/);
  // 2 & 3. Strict keys + system XP fields blocked on profile create/update
  assert.match(rules, /!\('seasonXp' in incoming\(\)\)/);
  assert.match(rules, /!\('legacyXp' in incoming\(\)\)/);
  assert.match(rules, /data\.keys\(\)\.hasOnly\(/);
  // 4. PII isolated to owner or admin
  assert.match(rules, /match \/private\/\{docId\}[\s\S]*?isOwner\(userId\) \|\| isAdmin\(\)/);
  // 5 & 6. Reports enforce reporterId == request.auth.uid, status == open, admin-only reads
  assert.match(rules, /incoming\(\)\.status == 'open'/);
  assert.match(rules, /match \/reports\/\{reportId\}[\s\S]*?allow get: if isValidId\(reportId\) && isAdmin\(\);/);
  // 7. ID poisoning guard
  assert.match(rules, /function isValidId\(id\)/);
  // 8. Verified email guard
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  // 9 & 10. Sealed Universe starts pending, keeper role locked
  assert.match(rules, /incoming\(\)\.status == 'pending'/);
  assert.match(rules, /incoming\(\)\.role == 'voyager'/);
  // 11. Server timestamp enforcement
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);
  // No client role claims trusted
  assert.doesNotMatch(rules, /request\.auth\.token\.role|request\.auth\.token\.admin/);
});
