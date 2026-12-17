import test from 'node:test';
import assert from 'node:assert/strict';
import { formatGoogleAuthError } from './authErrors';

test('formatGoogleAuthError explains unauthorized-domain with current hostname', () => {
  const msg = formatGoogleAuthError(
    { code: 'auth/unauthorized-domain' },
    'marty.github.io'
  );
  assert.match(msg, /marty\.github\.io/);
  assert.match(msg, /Authorized domains/);
});

test('formatGoogleAuthError explains popup-blocked and in-app browser errors', () => {
  const blocked = formatGoogleAuthError({ code: 'auth/popup-blocked' });
  assert.match(blocked, /pop-up/i);

  const unsupported = formatGoogleAuthError({
    code: 'auth/operation-not-supported-in-this-environment',
  });
  assert.match(unsupported, /Chrome|Safari/);
});

test('formatGoogleAuthError preserves unknown error codes for debugging', () => {
  const unknown = formatGoogleAuthError({ code: 'auth/custom-failure' });
  assert.match(unknown, /auth\/custom-failure/);
});
