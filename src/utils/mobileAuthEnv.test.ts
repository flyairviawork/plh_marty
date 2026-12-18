import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canUseRedirectAuth,
  detectIOSUserAgent,
  detectInAppBrowser,
  detectMobileUserAgent,
} from './mobileAuthEnv';

test('detectInAppBrowser flags Zalo, Facebook, Messenger, and Android WebView', () => {
  assert.equal(
    detectInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Zalo/24.05.01'),
    true
  );
  assert.equal(
    detectInAppBrowser('Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36'),
    true
  );
  assert.equal(
    detectInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) FBAN/FBIOS'),
    true
  );
  assert.equal(
    detectInAppBrowser(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1'
    ),
    false
  );
});

test('detectMobileUserAgent and detectIOSUserAgent classify mobile and desktop UAs', () => {
  const iphone =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
  const android =
    'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36';
  const desktop =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36';

  assert.equal(detectMobileUserAgent(iphone), true);
  assert.equal(detectIOSUserAgent(iphone), true);
  assert.equal(detectMobileUserAgent(android), true);
  assert.equal(detectIOSUserAgent(android), false);
  assert.equal(detectMobileUserAgent(desktop), false);
});

test('canUseRedirectAuth disables redirect inside iframes and in-app WebViews', () => {
  assert.equal(
    canUseRedirectAuth({
      isMobile: true,
      isIOS: false,
      isInAppBrowser: false,
      isStandalonePwa: false,
      isInsideIframe: false,
    }),
    true
  );
  assert.equal(
    canUseRedirectAuth({
      isMobile: true,
      isIOS: false,
      isInAppBrowser: true,
      isStandalonePwa: false,
      isInsideIframe: false,
    }),
    false
  );
  assert.equal(
    canUseRedirectAuth({
      isMobile: false,
      isIOS: false,
      isInAppBrowser: false,
      isStandalonePwa: false,
      isInsideIframe: true,
    }),
    false
  );
});
