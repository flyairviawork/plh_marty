import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { canUseRedirectAuth, getMobileAuthEnvironment } from '../utils/mobileAuthEnv';

export const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
];

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({
  prompt: 'select_account',
});

let isSigningIn = false;
// Access token is kept strictly in memory (never localStorage or sessionStorage).
let cachedAccessToken: string | null = null;

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => resolve(fallback), ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (redirectError?: unknown) => void
) => {
  let unsubscribeAuth: (() => void) | null = null;
  let cancelled = false;

  const bootstrap = async () => {
    let pendingError: unknown = undefined;

    try {
      const redirectResult = await withTimeout(getRedirectResult(auth), 6000, null);
      if (redirectResult) {
        const credential = GoogleAuthProvider.credentialFromResult(redirectResult);
        if (credential?.accessToken) {
          cachedAccessToken = credential.accessToken;
          if (!cancelled) {
            onAuthSuccess?.(redirectResult.user, cachedAccessToken);
          }
        }
      }
    } catch (err) {
      console.error('Redirect sign-in error:', err);
      pendingError = err;
    }

    if (cancelled) return;

    unsubscribeAuth = onAuthStateChanged(auth, (user: User | null) => {
      if (user) {
        if (cachedAccessToken) {
          onAuthSuccess?.(user, cachedAccessToken);
        } else if (!isSigningIn) {
          cachedAccessToken = null;
          const errToReport = pendingError;
          pendingError = undefined;
          onAuthFailure?.(errToReport);
        }
      } else {
        cachedAccessToken = null;
        const errToReport = pendingError;
        pendingError = undefined;
        onAuthFailure?.(errToReport);
      }
    });
  };

  void bootstrap();

  return () => {
    cancelled = true;
    unsubscribeAuth?.();
  };
};

export const googleSignInRedirect = async (): Promise<void> => {
  isSigningIn = true;
  try {
    await signInWithRedirect(auth, provider);
  } catch (err) {
    isSigningIn = false;
    throw err;
  }
};

export const googleSignIn = async (): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  const env = getMobileAuthEnvironment();

  // Standalone mobile PWAs cannot reliably receive window.opener messages from popups.
  if (env.isMobile && env.isStandalonePwa && !env.isIOS && canUseRedirectAuth(env)) {
    await googleSignInRedirect();
    return null;
  }

  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Không nhận được mã truy cập từ Google.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';

    // Automatically fall back to redirect on mobile browsers when popups are blocked.
    if (
      canUseRedirectAuth(env) &&
      env.isMobile &&
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment')
    ) {
      await signInWithRedirect(auth, provider);
      return null;
    }

    throw err;
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = (): string | null => {
  return cachedAccessToken;
};

export const clearCachedToken = () => {
  cachedAccessToken = null;
};

export const logout = async () => {
  cachedAccessToken = null;
  await auth.signOut();
};
