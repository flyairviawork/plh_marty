export interface MobileAuthEnvironment {
  isMobile: boolean;
  isIOS: boolean;
  isInAppBrowser: boolean;
  isStandalonePwa: boolean;
  isInsideIframe: boolean;
}

const IN_APP_BROWSER_REGEX =
  /Zalo|FBAN|FBAV|FB_IAB|FBIOS|Instagram|Line\/|MicroMessenger|WeChat|TikTok|musical_ly|Twitter|; wv\)/i;

const MOBILE_UA_REGEX = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i;

export function detectInAppBrowser(userAgent: string): boolean {
  return IN_APP_BROWSER_REGEX.test(userAgent);
}

export function detectMobileUserAgent(userAgent: string): boolean {
  return MOBILE_UA_REGEX.test(userAgent);
}

export function detectIOSUserAgent(userAgent: string): boolean {
  return /iPhone|iPad|iPod/i.test(userAgent);
}

export function getMobileAuthEnvironment(): MobileAuthEnvironment {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isMobile: false,
      isIOS: false,
      isInAppBrowser: false,
      isStandalonePwa: false,
      isInsideIframe: false,
    };
  }

  const ua = navigator.userAgent || '';
  const isStandalonePwa =
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;

  let isInsideIframe = false;
  try {
    isInsideIframe = window.self !== window.top;
  } catch {
    isInsideIframe = true;
  }

  return {
    isMobile: detectMobileUserAgent(ua),
    isIOS: detectIOSUserAgent(ua),
    isInAppBrowser: detectInAppBrowser(ua),
    isStandalonePwa,
    isInsideIframe,
  };
}

/**
 * Determines whether Firebase signInWithRedirect can be used safely as a fallback
 * (redirect cannot render Google OAuth inside cross-origin iframes or blocked WebViews).
 */
export function canUseRedirectAuth(env: MobileAuthEnvironment): boolean {
  return !env.isInsideIframe && !env.isInAppBrowser;
}
