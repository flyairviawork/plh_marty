import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/calendar.events',
];

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

// Keep Firebase user identity persisted across mobile PWA backgrounding/reloads.
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore on restricted storage environments
});

let isSigningIn = false;
// Access token is kept strictly in memory (never localStorage or sessionStorage).
let cachedAccessToken: string | null = null;

function createGoogleProvider(options?: {
  forceAccountSelect?: boolean;
  forceConsent?: boolean;
  loginHint?: string | null;
}): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  SCOPES.forEach((scope) => provider.addScope(scope));

  const customParams: Record<string, string> = {};
  if (options?.forceConsent) {
    customParams.prompt = 'consent';
    const hint = options?.loginHint ?? auth.currentUser?.email ?? null;
    if (hint) {
      customParams.login_hint = hint;
    }
  } else if (options?.forceAccountSelect) {
    customParams.prompt = 'select_account';
  } else {
    const hint = options?.loginHint ?? auth.currentUser?.email ?? null;
    if (hint) {
      customParams.login_hint = hint;
    }
  }

  if (Object.keys(customParams).length > 0) {
    provider.setCustomParameters(customParams);
  }

  return provider;
}

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void,
  onNeedsTokenRefresh?: (user: User) => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        if (onNeedsTokenRefresh) {
          onNeedsTokenRefresh(user);
        } else {
          onAuthFailure?.();
        }
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export interface GoogleSignInOptions {
  forceAccountSelect?: boolean;
  forceConsent?: boolean;
  loginHint?: string | null;
}

/**
 * Uses signInWithPopup across both desktop and mobile (including installed Android/iOS PWAs).
 * Uses `login_hint` for the already signed-in user by default so returning from the home screen
 * reconnects the exact same account instead of forcing a different account picker.
 */
export const googleSignIn = async (
  options?: GoogleSignInOptions
): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  try {
    isSigningIn = true;
    const provider = createGoogleProvider(options);
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Không nhận được mã truy cập từ Google.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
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
