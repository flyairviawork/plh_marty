import type {
  AccountProfile,
  ActiveTab,
  CalendarTask,
  DebtRecord,
  DebtRepayment,
  PersonalGoal,
  SheetIdsMap,
  Transaction,
} from '../types';
import { DEFAULT_ACCOUNT_PROFILE } from './sheetsCodec';

const WORKSPACE_CACHE_PREFIX = 'nhipsong_workspace_cache_v1_';
const ACTIVE_TAB_PREFIX = 'nhipsong_active_tab_v1_';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Non-secret last-synced workspace snapshot for an authenticated Firebase user.
 * Strictly NEVER stores OAuth access tokens or credentials.
 */
export interface CachedWorkspaceSnapshot {
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  sheetIds: SheetIdsMap;
  transactions: Transaction[];
  tasks: CalendarTask[];
  goals: PersonalGoal[];
  debts?: DebtRecord[];
  debtRepayments?: DebtRepayment[];
  accountProfile: AccountProfile;
  lastSyncedAt: string | null;
  cachedAt: string;
}

const VALID_TABS: ReadonlySet<ActiveTab> = new Set([
  'calendar',
  'finance',
  'goals',
  'sync',
  'account',
]);

function normalizeEmailKey(email: string | null | undefined): string | null {
  if (!email) return null;
  const trimmed = email.trim().toLowerCase();
  return trimmed ? trimmed : null;
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function saveWorkspaceCache(
  email: string | null | undefined,
  snapshot: Omit<CachedWorkspaceSnapshot, 'cachedAt'>,
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  const keyEmail = normalizeEmailKey(email);
  if (!keyEmail || !storage || !snapshot.spreadsheetId) return false;

  const cleanPayload: CachedWorkspaceSnapshot = {
    spreadsheetId: snapshot.spreadsheetId,
    spreadsheetTitle: snapshot.spreadsheetTitle,
    spreadsheetUrl: snapshot.spreadsheetUrl,
    sheetIds: snapshot.sheetIds,
    transactions: snapshot.transactions,
    tasks: snapshot.tasks,
    goals: snapshot.goals,
    debts: snapshot.debts ?? [],
    debtRepayments: snapshot.debtRepayments ?? [],
    accountProfile: snapshot.accountProfile,
    lastSyncedAt: snapshot.lastSyncedAt,
    cachedAt: new Date().toISOString(),
  };

  try {
    storage.setItem(`${WORKSPACE_CACHE_PREFIX}${keyEmail}`, JSON.stringify(cleanPayload));
    return true;
  } catch {
    return false;
  }
}

export function loadWorkspaceCache(
  email: string | null | undefined,
  storage: StorageLike | null = getDefaultStorage()
): CachedWorkspaceSnapshot | null {
  const keyEmail = normalizeEmailKey(email);
  if (!keyEmail || !storage) return null;

  try {
    const raw = storage.getItem(`${WORKSPACE_CACHE_PREFIX}${keyEmail}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedWorkspaceSnapshot>;
    if (!parsed || typeof parsed.spreadsheetId !== 'string' || !parsed.spreadsheetId) {
      return null;
    }

    return {
      spreadsheetId: parsed.spreadsheetId,
      spreadsheetTitle:
        typeof parsed.spreadsheetTitle === 'string' && parsed.spreadsheetTitle
          ? parsed.spreadsheetTitle
          : 'Nhịp Sống - Quản Lý Cá Nhân',
      spreadsheetUrl: typeof parsed.spreadsheetUrl === 'string' ? parsed.spreadsheetUrl : '',
      sheetIds: parsed.sheetIds && typeof parsed.sheetIds === 'object' ? parsed.sheetIds : {},
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      goals: Array.isArray(parsed.goals) ? parsed.goals : [],
      debts: Array.isArray(parsed.debts) ? parsed.debts : [],
      debtRepayments: Array.isArray(parsed.debtRepayments) ? parsed.debtRepayments : [],
      accountProfile:
        parsed.accountProfile && typeof parsed.accountProfile === 'object'
          ? {
              ...DEFAULT_ACCOUNT_PROFILE,
              ...parsed.accountProfile,
              wallets:
                Array.isArray(parsed.accountProfile.wallets) &&
                parsed.accountProfile.wallets.length > 0
                  ? parsed.accountProfile.wallets
                  : DEFAULT_ACCOUNT_PROFILE.wallets,
            }
          : DEFAULT_ACCOUNT_PROFILE,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
      cachedAt: typeof parsed.cachedAt === 'string' ? parsed.cachedAt : '',
    };
  } catch {
    return null;
  }
}

export function clearWorkspaceCache(
  email: string | null | undefined,
  storage: StorageLike | null = getDefaultStorage()
): void {
  const keyEmail = normalizeEmailKey(email);
  if (!keyEmail || !storage) return;
  try {
    storage.removeItem(`${WORKSPACE_CACHE_PREFIX}${keyEmail}`);
  } catch {
    // Ignore storage removal errors
  }
}

export function saveLastActiveTab(
  email: string | null | undefined,
  tab: ActiveTab,
  storage: StorageLike | null = getDefaultStorage()
): void {
  const keyEmail = normalizeEmailKey(email);
  if (!keyEmail || !storage || !VALID_TABS.has(tab)) return;
  try {
    storage.setItem(`${ACTIVE_TAB_PREFIX}${keyEmail}`, tab);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLastActiveTab(
  email: string | null | undefined,
  storage: StorageLike | null = getDefaultStorage()
): ActiveTab | null {
  const keyEmail = normalizeEmailKey(email);
  if (!keyEmail || !storage) return null;
  try {
    const raw = storage.getItem(`${ACTIVE_TAB_PREFIX}${keyEmail}`);
    if (raw && VALID_TABS.has(raw as ActiveTab)) {
      return raw as ActiveTab;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearLastActiveTab(
  email: string | null | undefined,
  storage: StorageLike | null = getDefaultStorage()
): void {
  const keyEmail = normalizeEmailKey(email);
  if (!keyEmail || !storage) return;
  try {
    storage.removeItem(`${ACTIVE_TAB_PREFIX}${keyEmail}`);
  } catch {
    // Ignore storage errors
  }
}
