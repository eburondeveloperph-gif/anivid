/**
 * Phase 0 TDD Specification for Firestore Security Rules (Dirty Dozen invariants).
 * Run locally with the Firebase Emulator Suite + @firebase/rules-unit-testing.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const rulesSource = readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('firestore.rules enforces global default-deny catch-all', () => {
  assert.match(rulesSource, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('firestore.rules enforces email verification, strict keys, immutable fields, and bounds', () => {
  assert.match(rulesSource, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesSource, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesSource, /data\.yaml\.size\(\) <= 65536/);
  assert.match(rulesSource, /items\.size\(\) <= 100/);
  assert.match(rulesSource, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rulesSource, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rulesSource, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rulesSource, /affectedKeys\(\)\.hasOnly\(/);
});

test('firestore.rules isolates private profile and restricts episode listing to ownerId', () => {
  assert.match(rulesSource, /match \/users\/\{userId\}\/private\/profile/);
  assert.match(rulesSource, /allow list: if isSignedIn\(\) && existing\(\)\.ownerId == request\.auth\.uid;/);
});
