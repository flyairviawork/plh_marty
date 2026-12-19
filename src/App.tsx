import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  FolderOpen,
  Loader2,
} from 'lucide-react';
import { NsIcon, type NsIconName } from './components/NsIcon';
import type {
  AccountProfile,
  ActiveTab,
  CalendarTask,
  ConfirmDialogState,
  DebtRecord,
  DebtRepayment,
  DriveSpreadsheetItem,
  PersonalGoal,
  SheetIdsMap,
  SpreadsheetInfo,
  Transaction,
} from './types';
import {
  clearCachedToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/googleAuth';
import {
  AuthExpiredError,
  DEFAULT_SPREADSHEET_TITLE,
  appendDebtToSheet,
  appendDebtsBatchToSheet,
  appendGoalToSheet,
  appendGoalsBatchToSheet,
  appendTaskToSheet,
  appendTasksBatchToSheet,
  appendTransactionToSheet,
  appendTransactionsBatchToSheet,
  createAppSpreadsheet,
  deleteSheetRow,
  ensureSpreadsheetTabs,
  fetchWorkspaceData,
  findAppSpreadsheet,
  invalidateSpreadsheetMetaCache,
  listAppSpreadsheets,
  recordDebtRepaymentInSheet,
  saveAccountProfileToSheet,
  updateDebtInSheet,
  updateGoalInSheet,
  updateTaskInSheet,
  updateTasksBatchInSheet,
  updateTransactionInSheet,
} from './services/sheetsApi';
import {
  CalendarPermissionError,
  createGoogleCalendarEvent,
  deleteGoogleCalendarEvent,
  invalidateGoogleCalendarCache,
  listGoogleCalendarEvents,
  updateGoogleCalendarEvent,
} from './services/googleCalendarApi';
import { formatVnd } from './utils/domainMath';
import { computeRepaymentPreview } from './utils/debtMath';
import { formatGoogleAuthError } from './utils/authErrors';
import {
  computeCalendarSyncPlan,
  mergeTasksWithGoogleEvents,
  type GoogleCalendarEvent,
} from './utils/googleCalendarMapper';
import { DEFAULT_ACCOUNT_PROFILE, TAB_NAMES, createItemId } from './utils/sheetsCodec';
import {
  applyRowDeletionShift,
  hasAllRequiredSheetIds,
  runWithConcurrency,
  shouldSkipAutoSync,
  upsertRowItem,
} from './utils/syncOptimizer';
import {
  clearLastActiveTab,
  clearWorkspaceCache,
  loadLastActiveTab,
  loadWorkspaceCache,
  saveLastActiveTab,
  saveWorkspaceCache,
} from './utils/workspaceCache';
import { SignedOutLanding } from './components/SignedOutLanding';
import type { EmergencyFundSettings } from './components/FinanceView';
import type { RecordRepaymentPayload } from './components/DebtLedgerView';
import { ConfirmActionDialog } from './components/ConfirmActionDialog';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';

const loadSheetSetupModule = () => import('./components/SheetSetupScreen');
const loadFinanceModule = () => import('./components/FinanceView');
const loadCalendarModule = () => import('./components/CalendarView');
const loadGoalsModule = () => import('./components/GoalsView');
const loadSyncSettingsModule = () => import('./components/SyncSettingsView');
const loadAccountModule = () => import('./components/AccountView');

const SheetSetupScreen = lazy(() =>
  loadSheetSetupModule().then((m) => ({ default: m.SheetSetupScreen }))
);
const FinanceView = lazy(() => loadFinanceModule().then((m) => ({ default: m.FinanceView })));
const CalendarView = lazy(() => loadCalendarModule().then((m) => ({ default: m.CalendarView })));
const GoalsView = lazy(() => loadGoalsModule().then((m) => ({ default: m.GoalsView })));
const SyncSettingsView = lazy(() =>
  loadSyncSettingsModule().then((m) => ({ default: m.SyncSettingsView }))
);
const AccountView = lazy(() => loadAccountModule().then((m) => ({ default: m.AccountView })));

function preloadTabChunk(tab: ActiveTab): void {
  if (tab === 'finance') void loadFinanceModule();
  else if (tab === 'calendar') void loadCalendarModule();
  else if (tab === 'goals') void loadGoalsModule();
  else if (tab === 'sync') void loadSyncSettingsModule();
  else if (tab === 'account') void loadAccountModule();
}

function TabViewSkeleton() {
  return (
    <div className="space-y-3 py-2 animate-pulse" aria-busy="true" aria-label="Đang tải trang...">
      <div className="h-24 rounded-2xl bg-slate-200/70" />
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5">
        <div className="h-20 rounded-xl bg-slate-200/60" />
        <div className="h-20 rounded-xl bg-slate-200/60" />
        <div className="h-20 rounded-xl bg-slate-200/60 hidden lg:block" />
      </div>
      <div className="h-64 rounded-2xl bg-slate-200/60" />
    </div>
  );
}

const SHEET_ID_STORAGE_PREFIX = 'nhipsong_sheet_id_';
const GCAL_SYNC_PREF_KEY = 'nhipsong_gcal_sync_enabled_v1';

function loadCalendarSyncPref(): boolean {
  try {
    const val = window.localStorage.getItem(GCAL_SYNC_PREF_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

function getSavedSheetId(email: string | null | undefined): string | null {
  if (!email) return null;
  try {
    return window.localStorage.getItem(`${SHEET_ID_STORAGE_PREFIX}${email}`);
  } catch {
    return null;
  }
}

function saveSheetId(email: string | null | undefined, spreadsheetId: string) {
  if (!email) return;
  try {
    window.localStorage.setItem(`${SHEET_ID_STORAGE_PREFIX}${email}`, spreadsheetId);
  } catch {
    // Ignore storage quota errors
  }
}

function clearSavedSheetId(email: string | null | undefined) {
  if (!email) return;
  try {
    window.localStorage.removeItem(`${SHEET_ID_STORAGE_PREFIX}${email}`);
  } catch {
    // Ignore storage errors
  }
}

function formatTimeNow(): string {
  return new Date().toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function App() {
  // Auth state
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Connected Google Sheet & Drive state
  const [isDiscoveringSheet, setIsDiscoveringSheet] = useState(false);
  const [hasDiscoveredSheet, setHasDiscoveredSheet] = useState(false);
  const [spreadsheetId, setSpreadsheetId] = useState<string | null>(null);
  const [spreadsheetTitle, setSpreadsheetTitle] = useState(DEFAULT_SPREADSHEET_TITLE);
  const [spreadsheetUrl, setSpreadsheetUrl] = useState('');
  const [sheetIds, setSheetIds] = useState<SheetIdsMap>({});
  const [driveFiles, setDriveFiles] = useState<DriveSpreadsheetItem[]>([]);

  // Live Google Sheets & Google Calendar data
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [tasks, setTasks] = useState<CalendarTask[]>([]);
  const [googleEvents, setGoogleEvents] = useState<GoogleCalendarEvent[]>([]);
  const [goals, setGoals] = useState<PersonalGoal[]>([]);
  const [debts, setDebts] = useState<DebtRecord[]>([]);
  const [debtRepayments, setDebtRepayments] = useState<DebtRepayment[]>([]);
  const [accountProfile, setAccountProfile] = useState<AccountProfile>(DEFAULT_ACCOUNT_PROFILE);
  const hasAppliedDefaultTabRef = useRef(false);

  // UI & Sync state
  const [activeTab, setActiveTab] = useState<ActiveTab>('calendar');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSyncingCalendar, setIsSyncingCalendar] = useState(false);
  const [calendarSyncEnabled, setCalendarSyncEnabled] = useState<boolean>(loadCalendarSyncPref);
  const [calendarPermissionNeeded, setCalendarPermissionNeeded] = useState(false);
  const [isInitialDataLoad, setIsInitialDataLoad] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Sync deduplication, auto-sync throttling, and latest snapshot ref for instant post-write cache persistence
  const inFlightSyncRef = useRef<Promise<void> | null>(null);
  const lastSyncAtMsRef = useRef<number>(0);
  const workspaceRef = useRef({
    spreadsheetId: null as string | null,
    spreadsheetTitle: DEFAULT_SPREADSHEET_TITLE,
    spreadsheetUrl: '',
    sheetIds: {} as SheetIdsMap,
    transactions: [] as Transaction[],
    tasks: [] as CalendarTask[],
    goals: [] as PersonalGoal[],
    debts: [] as DebtRecord[],
    debtRepayments: [] as DebtRepayment[],
    accountProfile: DEFAULT_ACCOUNT_PROFILE,
  });

  workspaceRef.current = {
    spreadsheetId,
    spreadsheetTitle,
    spreadsheetUrl,
    sheetIds,
    transactions,
    tasks,
    goals,
    debts,
    debtRepayments,
    accountProfile,
  };

  const persistLocalSnapshot = useCallback(
    (
      patch: Partial<{
        transactions: Transaction[];
        tasks: CalendarTask[];
        goals: PersonalGoal[];
        debts: DebtRecord[];
        debtRepayments: DebtRepayment[];
        accountProfile: AccountProfile;
      }>
    ) => {
      const syncedTime = formatTimeNow();
      setLastSyncedAt(syncedTime);
      lastSyncAtMsRef.current = Date.now();
      const snap = workspaceRef.current;
      if (user?.email && snap.spreadsheetId) {
        saveWorkspaceCache(user.email, {
          spreadsheetId: snap.spreadsheetId,
          spreadsheetTitle: snap.spreadsheetTitle,
          spreadsheetUrl: snap.spreadsheetUrl,
          sheetIds: snap.sheetIds,
          transactions: patch.transactions ?? snap.transactions,
          tasks: patch.tasks ?? snap.tasks,
          goals: patch.goals ?? snap.goals,
          debts: patch.debts ?? snap.debts,
          debtRepayments: patch.debtRepayments ?? snap.debtRepayments,
          accountProfile: patch.accountProfile ?? snap.accountProfile,
          lastSyncedAt: syncedTime,
        });
      }
    },
    [user?.email]
  );

  const mergedCalendarTasks = useMemo(
    () => mergeTasksWithGoogleEvents(tasks, googleEvents),
    [tasks, googleEvents]
  );

  const calendarSyncPlan = useMemo(
    () => computeCalendarSyncPlan(tasks, googleEvents),
    [tasks, googleEvents]
  );

  const handleToggleCalendarSync = useCallback((enabled: boolean) => {
    setCalendarSyncEnabled(enabled);
    try {
      window.localStorage.setItem(GCAL_SYNC_PREF_KEY, String(enabled));
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Mandatory explicit confirmation dialog state
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [isMutating, setIsMutating] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Remember user's active tab on this device so returning from home screen reopens the exact screen
  const handleSelectTab = useCallback(
    (tab: ActiveTab) => {
      setActiveTab(tab);
      if (user?.email) {
        saveLastActiveTab(user.email, tab);
      }
    },
    [user?.email]
  );

  const handleAuthError = useCallback(
    (err: unknown): boolean => {
      if (err instanceof AuthExpiredError) {
        clearCachedToken();
        setToken(null);
        // Stay inside the workspace if the user is signed in and has data loaded;
        // prompt inline 1-tap reconnect for the same Google account instead of kicking them out.
        if (spreadsheetId) {
          setSyncError(null);
          showToast('Phiên đồng bộ Google Sheets tạm hết hạn. Nhấn "Kết nối lại" để tiếp tục.');
        } else {
          setNeedsAuth(true);
          setAuthNotice(err.message);
        }
        return true;
      }
      return false;
    },
    [spreadsheetId, showToast]
  );

  // Subscribe to Firebase auth state
  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setHasDiscoveredSheet(false);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      },
      (returningUser) => {
        // Firebase Auth kept the user signed in across mobile home-screen / PWA reload,
        // while the in-memory OAuth access token was cleared by the browser.
        setUser(returningUser);
        setToken(null);

        const cached = loadWorkspaceCache(returningUser.email);
        if (cached) {
          setSpreadsheetId(cached.spreadsheetId);
          setSpreadsheetTitle(cached.spreadsheetTitle);
          setSpreadsheetUrl(cached.spreadsheetUrl);
          setSheetIds(cached.sheetIds);
          setTransactions(cached.transactions);
          setTasks(cached.tasks);
          setGoals(cached.goals);
          setDebts(cached.debts ?? []);
          setDebtRepayments(cached.debtRepayments ?? []);
          setAccountProfile(cached.accountProfile);
          setLastSyncedAt(cached.lastSyncedAt);
          setHasDiscoveredSheet(true);

          const savedTab = loadLastActiveTab(returningUser.email);
          hasAppliedDefaultTabRef.current = true;
          setActiveTab(savedTab ?? cached.accountProfile.defaultTab);
          setNeedsAuth(false);
        } else {
          setHasDiscoveredSheet(false);
          setNeedsAuth(true);
        }
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  // Pull live events from user's primary Google Calendar (uses ETag 304 when unchanged)
  const loadGoogleCalendar = useCallback(
    async (
      activeToken: string,
      forceRefresh = false
    ): Promise<GoogleCalendarEvent[] | null> => {
      setIsSyncingCalendar(true);
      try {
        const events = await listGoogleCalendarEvents(activeToken, { forceRefresh });
        setGoogleEvents(events);
        setCalendarPermissionNeeded(false);
        return events;
      } catch (err) {
        if (err instanceof CalendarPermissionError) {
          setCalendarPermissionNeeded(true);
          setGoogleEvents([]);
          return null;
        }
        handleAuthError(err);
        return null;
      } finally {
        setIsSyncingCalendar(false);
      }
    },
    [handleAuthError]
  );

  // Load workspace data from a connected Google Sheet (+ Google Calendar in parallel)
  // Deduplicates in-flight requests and skips redundant tab metadata round-trips when verified.
  const loadFromSheet = useCallback(
    async (
      activeToken: string,
      targetSheetId: string,
      showSpinner = false,
      options?: {
        includeCalendar?: boolean;
        forceVerifyTabs?: boolean;
        knownInfo?: SpreadsheetInfo | null;
      }
    ) => {
      if (inFlightSyncRef.current && !options?.forceVerifyTabs) {
        return inFlightSyncRef.current;
      }

      const runSync = async () => {
        if (showSpinner) setIsInitialDataLoad(true);
        setIsSyncing(true);
        setSyncError(null);

        // Pull Google Calendar events concurrently without blocking Google Sheets
        if (options?.includeCalendar !== false) {
          void loadGoogleCalendar(activeToken, Boolean(options?.forceVerifyTabs));
        }

        const currentSnap = workspaceRef.current;
        const knownInfo: SpreadsheetInfo | null =
          options?.knownInfo ??
          (currentSnap.spreadsheetId === targetSheetId &&
          hasAllRequiredSheetIds(currentSnap.sheetIds)
            ? {
                spreadsheetId: targetSheetId,
                title: currentSnap.spreadsheetTitle,
                spreadsheetUrl: currentSnap.spreadsheetUrl,
                sheetIds: currentSnap.sheetIds,
              }
            : null);

        try {
          const data = await fetchWorkspaceData(activeToken, targetSheetId, {
            forceVerifyTabs: options?.forceVerifyTabs,
            knownInfo,
          });
          const syncedTime = formatTimeNow();
          lastSyncAtMsRef.current = Date.now();
          setTransactions(data.transactions);
          setTasks(data.tasks);
          setGoals(data.goals);
          setDebts(data.debts);
          setDebtRepayments(data.debtRepayments);
          setAccountProfile(data.accountProfile);
          if (!hasAppliedDefaultTabRef.current) {
            hasAppliedDefaultTabRef.current = true;
            const savedTab = loadLastActiveTab(user?.email);
            setActiveTab(savedTab ?? data.accountProfile.defaultTab);
          }
          setSheetIds(data.sheetIds);
          setSpreadsheetTitle(data.spreadsheetTitle);
          setSpreadsheetUrl(data.spreadsheetUrl);
          setLastSyncedAt(syncedTime);

          if (user?.email) {
            saveWorkspaceCache(user.email, {
              spreadsheetId: targetSheetId,
              spreadsheetTitle: data.spreadsheetTitle,
              spreadsheetUrl: data.spreadsheetUrl,
              sheetIds: data.sheetIds,
              transactions: data.transactions,
              tasks: data.tasks,
              goals: data.goals,
              debts: data.debts,
              debtRepayments: data.debtRepayments,
              accountProfile: data.accountProfile,
              lastSyncedAt: syncedTime,
            });
          }
        } catch (err) {
          if (!handleAuthError(err)) {
            setSyncError(
              err instanceof Error
                ? err.message
                : 'Không thể đồng bộ dữ liệu từ Google Sheets. Vui lòng thử lại.'
            );
          }
        } finally {
          setIsSyncing(false);
          setIsInitialDataLoad(false);
        }
      };

      const promise = runSync().finally(() => {
        if (inFlightSyncRef.current === promise) {
          inFlightSyncRef.current = null;
        }
      });
      inFlightSyncRef.current = promise;
      return promise;
    },
    [handleAuthError, loadGoogleCalendar, user?.email]
  );

  // Auto-discover user's spreadsheet after sign-in with instant Stale-While-Revalidate cache hydration
  const discoverOrConnectSheet = useCallback(
    async (activeToken: string, activeUser: User) => {
      setSyncError(null);

      // Instant hydration from local cache if available: renders workspace in <50ms while syncing live data in background
      const cached = loadWorkspaceCache(activeUser.email);
      if (cached && cached.spreadsheetId) {
        setSpreadsheetId(cached.spreadsheetId);
        setSpreadsheetTitle(cached.spreadsheetTitle);
        setSpreadsheetUrl(cached.spreadsheetUrl);
        setSheetIds(cached.sheetIds);
        setTransactions(cached.transactions);
        setTasks(cached.tasks);
        setGoals(cached.goals);
        setDebts(cached.debts ?? []);
        setDebtRepayments(cached.debtRepayments ?? []);
        setAccountProfile(cached.accountProfile);
        setLastSyncedAt(cached.lastSyncedAt);
        if (!hasAppliedDefaultTabRef.current) {
          hasAppliedDefaultTabRef.current = true;
          const savedTab = loadLastActiveTab(activeUser.email);
          setActiveTab(savedTab ?? cached.accountProfile.defaultTab);
        }
        setHasDiscoveredSheet(true);
        setIsDiscoveringSheet(false);

        const knownInfo: SpreadsheetInfo | null = hasAllRequiredSheetIds(cached.sheetIds)
          ? {
              spreadsheetId: cached.spreadsheetId,
              title: cached.spreadsheetTitle,
              spreadsheetUrl: cached.spreadsheetUrl,
              sheetIds: cached.sheetIds,
            }
          : null;

        // Refresh live Sheets + Drive list in parallel without blocking UI
        void listAppSpreadsheets(activeToken)
          .then((files) => setDriveFiles(files))
          .catch(() => {});
        await loadFromSheet(activeToken, cached.spreadsheetId, false, { knownInfo });
        return;
      }

      setIsDiscoveringSheet(true);
      try {
        // List spreadsheets linked with this app in Google Drive
        listAppSpreadsheets(activeToken)
          .then((files) => setDriveFiles(files))
          .catch(() => {
            // Non-blocking: Drive listing can be retried on Sync tab
          });

        const savedId = getSavedSheetId(activeUser.email);
        if (savedId) {
          try {
            const info = await ensureSpreadsheetTabs(activeToken, savedId);
            setSpreadsheetId(info.spreadsheetId);
            setSpreadsheetTitle(info.title);
            setSpreadsheetUrl(info.spreadsheetUrl);
            setSheetIds(info.sheetIds);
            await loadFromSheet(activeToken, info.spreadsheetId, true, { knownInfo: info });
            return;
          } catch (err) {
            if (handleAuthError(err)) return;
            // Saved sheet may have been deleted; fall through to Drive discovery
          }
        }

        try {
          const existing = await findAppSpreadsheet(activeToken);
          if (existing) {
            saveSheetId(activeUser.email, existing.spreadsheetId);
            setSpreadsheetId(existing.spreadsheetId);
            setSpreadsheetTitle(existing.title);
            setSpreadsheetUrl(existing.spreadsheetUrl);
            setSheetIds(existing.sheetIds);
            await loadFromSheet(activeToken, existing.spreadsheetId, true, { knownInfo: existing });
          } else {
            setSpreadsheetId(null);
          }
        } catch (err) {
          if (!handleAuthError(err)) {
            setSpreadsheetId(null);
            setSyncError(
              err instanceof Error
                ? err.message
                : 'Không thể tự động tìm bảng tính trên Google Drive. Bạn có thể tạo Sheet mới hoặc dán link bên dưới.'
            );
          }
        }
      } catch (err) {
        if (!handleAuthError(err)) {
          setSyncError(
            err instanceof Error ? err.message : 'Không thể tìm thấy bảng tính trên Google Drive.'
          );
        }
      } finally {
        setHasDiscoveredSheet(true);
        setIsDiscoveringSheet(false);
      }
    },
    [handleAuthError, loadFromSheet]
  );

  // Trigger discovery once per sign-in session (guarded by hasDiscoveredSheet to prevent loops)
  useEffect(() => {
    if (
      !needsAuth &&
      token &&
      user &&
      !spreadsheetId &&
      !hasDiscoveredSheet &&
      !isDiscoveringSheet
    ) {
      void discoverOrConnectSheet(token, user);
    }
  }, [
    needsAuth,
    token,
    user,
    spreadsheetId,
    hasDiscoveredSheet,
    isDiscoveringSheet,
    discoverOrConnectSheet,
  ]);

  // Pre-warm main inactive view chunks when browser is idle so tab switching is instantaneous
  useEffect(() => {
    if (needsAuth || !spreadsheetId) return;
    const warmChunks = () => {
      void loadFinanceModule();
      void loadCalendarModule();
      void loadGoalsModule();
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const idleId = w.requestIdleCallback(warmChunks, { timeout: 2000 });
      return () => w.cancelIdleCallback?.(idleId);
    }
    const timer = window.setTimeout(warmChunks, 1200);
    return () => window.clearTimeout(timer);
  }, [needsAuth, spreadsheetId]);

  // 2-way automatic pull when returning from Google Sheets app or periodically (throttled & deduplicated)
  useEffect(() => {
    if (!autoSyncEnabled || needsAuth || !token || !spreadsheetId) return;

    let resumeTimer: number | null = null;
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && !isMutating) {
        if (shouldSkipAutoSync(lastSyncAtMsRef.current, Date.now(), 12_000)) {
          return;
        }
        // Brief delay lets Android reconnect Wi-Fi/5G after returning from the home screen
        if (resumeTimer !== null) window.clearTimeout(resumeTimer);
        resumeTimer = window.setTimeout(() => {
          if (
            document.visibilityState === 'visible' &&
            navigator.onLine !== false &&
            !shouldSkipAutoSync(lastSyncAtMsRef.current, Date.now(), 12_000)
          ) {
            void loadFromSheet(token, spreadsheetId, false);
          }
        }, 450);
      }
    };

    const intervalId = window.setInterval(() => {
      if (
        document.visibilityState === 'visible' &&
        !isMutating &&
        navigator.onLine !== false &&
        !shouldSkipAutoSync(lastSyncAtMsRef.current, Date.now(), 30_000)
      ) {
        void loadFromSheet(token, spreadsheetId, false);
      }
    }, 60_000);

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      if (resumeTimer !== null) window.clearTimeout(resumeTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [autoSyncEnabled, needsAuth, token, spreadsheetId, isMutating, loadFromSheet]);

  const handleLogin = async (forceAccountSelect = false) => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn({
        forceAccountSelect,
        loginHint: forceAccountSelect ? null : user?.email ?? null,
      });
      if (result) {
        const isSameAccount = Boolean(user?.email && result.user.email === user.email);
        setUser(result.user);
        setToken(result.accessToken);
        setNeedsAuth(false);

        if (isSameAccount && spreadsheetId) {
          await loadFromSheet(result.accessToken, spreadsheetId, false);
          showToast('Đã kết nối lại và đồng bộ Google Sheets.');
        } else {
          hasAppliedDefaultTabRef.current = false;
          setHasDiscoveredSheet(false);
          setSpreadsheetId(null);
        }
      }
    } catch (err) {
      console.error('Login failed:', err);
      setAuthNotice(formatGoogleAuthError(err));
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSwitchAccount = async () => {
    setIsLoggingIn(true);
    setSyncError(null);
    try {
      const result = await googleSignIn({ forceAccountSelect: true });
      if (result) {
        invalidateSpreadsheetMetaCache();
        invalidateGoogleCalendarCache();
        hasAppliedDefaultTabRef.current = false;
        setHasDiscoveredSheet(false);
        setUser(result.user);
        setToken(result.accessToken);
        setNeedsAuth(false);
        setSpreadsheetId(null);
        setTransactions([]);
        setTasks([]);
        setGoogleEvents([]);
        setCalendarPermissionNeeded(false);
        setGoals([]);
        setDebts([]);
        setDebtRepayments([]);
        setAccountProfile(DEFAULT_ACCOUNT_PROFILE);
        setDriveFiles([]);
        showToast(`Đã chuyển sang tài khoản ${result.user.email || 'Google mới'}.`);
      }
    } catch (err) {
      console.error('Account switch failed:', err);
      setSyncError(formatGoogleAuthError(err));
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleRefreshSession = async () => {
    setIsLoggingIn(true);
    setSyncError(null);
    try {
      const prevEmail = user?.email;
      const result = await googleSignIn({
        forceAccountSelect: false,
        loginHint: prevEmail ?? null,
      });
      if (result) {
        setUser(result.user);
        setToken(result.accessToken);
        setNeedsAuth(false);
        if (result.user.email === prevEmail && spreadsheetId) {
          await loadFromSheet(result.accessToken, spreadsheetId, false);
          showToast('Đã kết nối lại và đồng bộ dữ liệu.');
        } else {
          hasAppliedDefaultTabRef.current = false;
          setHasDiscoveredSheet(false);
          setSpreadsheetId(null);
          setTransactions([]);
          setTasks([]);
          setGoals([]);
          setAccountProfile(DEFAULT_ACCOUNT_PROFILE);
          showToast(`Đã chuyển sang tài khoản ${result.user.email || 'Google mới'}.`);
        }
      }
    } catch (err) {
      console.error('Session refresh failed:', err);
      setSyncError(formatGoogleAuthError(err));
    } finally {
      setIsLoggingIn(false);
    }
  };

  const ensureActiveToken = useCallback(async (): Promise<string | null> => {
    if (token) return token;
    setIsLoggingIn(true);
    setSyncError(null);
    try {
      const result = await googleSignIn({
        forceAccountSelect: false,
        loginHint: user?.email ?? null,
      });
      if (result) {
        setUser(result.user);
        setToken(result.accessToken);
        setNeedsAuth(false);
        return result.accessToken;
      }
      return null;
    } catch (err) {
      console.error('Inline reconnect failed:', err);
      setSyncError(formatGoogleAuthError(err));
      return null;
    } finally {
      setIsLoggingIn(false);
    }
  }, [token, user?.email]);

  const handleManualSync = async () => {
    if (!spreadsheetId) return;
    const activeToken = await ensureActiveToken();
    if (!activeToken) return;
    await loadFromSheet(activeToken, spreadsheetId, false);
  };

  const handleClearLocalSheetCache = () => {
    clearSavedSheetId(user?.email);
    clearWorkspaceCache(user?.email);
    hasAppliedDefaultTabRef.current = false;
    setHasDiscoveredSheet(true);
    setSpreadsheetId(null);
    setTransactions([]);
    setTasks([]);
    setGoals([]);
    setAccountProfile(DEFAULT_ACCOUNT_PROFILE);
    showToast('Đã gỡ liên kết lưu trên trình duyệt. Hãy chọn hoặc tạo Sheet mới.');
  };

  const handleGrantCalendarPermission = async () => {
    setIsLoggingIn(true);
    setSyncError(null);
    try {
      const result = await googleSignIn({
        forceConsent: true,
        loginHint: user?.email ?? null,
      });
      if (result) {
        setUser(result.user);
        setToken(result.accessToken);
        setNeedsAuth(false);
        setCalendarPermissionNeeded(false);
        const events = await loadGoogleCalendar(result.accessToken);
        if (events !== null) {
          showToast(`Đã kết nối Google Calendar (${events.length} sự kiện).`);
        }
      }
    } catch (err) {
      console.error('Calendar permission grant failed:', err);
      setSyncError(formatGoogleAuthError(err));
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    const emailToClear = user?.email;
    await logout();
    invalidateSpreadsheetMetaCache();
    invalidateGoogleCalendarCache();
    clearWorkspaceCache(emailToClear);
    clearLastActiveTab(emailToClear);
    hasAppliedDefaultTabRef.current = false;
    setHasDiscoveredSheet(false);
    setUser(null);
    setToken(null);
    setSpreadsheetId(null);
    setTransactions([]);
    setTasks([]);
    setGoogleEvents([]);
    setCalendarPermissionNeeded(false);
    setGoals([]);
    setDebts([]);
    setDebtRepayments([]);
    setAccountProfile(DEFAULT_ACCOUNT_PROFILE);
    setNeedsAuth(true);
    setAuthNotice(null);
  };

  // Executes confirmed Google Sheets mutation safely
  const executeConfirmedAction = async () => {
    if (!confirmDialog) return;
    setIsMutating(true);
    setSyncError(null);
    try {
      await confirmDialog.onConfirm();
      setConfirmDialog(null);
    } catch (err) {
      setConfirmDialog(null);
      if (!handleAuthError(err)) {
        setSyncError(
          err instanceof Error ? err.message : 'Không thể ghi dữ liệu lên Google Sheets.'
        );
      }
    } finally {
      setIsMutating(false);
    }
  };

  // --- Confirmed Sheet Setup & Switching ---
  const requestCreateNewSheet = () => {
    if (!user) return;
    setConfirmDialog({
      title: 'Tạo Google Sheet mới trong Google Drive?',
      description:
        'Ứng dụng sẽ tạo một file Google Sheets mới thuộc tài khoản Google của bạn để lưu và đồng bộ hai chiều toàn bộ dữ liệu cá nhân.',
      confirmLabel: 'Xác nhận tạo Sheet',
      details: [
        `Tên tệp: ${DEFAULT_SPREADSHEET_TITLE}`,
        `4 trang tính sẽ được tạo: ${TAB_NAMES.FINANCE}, ${TAB_NAMES.CALENDAR}, ${TAB_NAMES.GOALS}, ${TAB_NAMES.ACCOUNT}`,
      ],
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;
        const created = await createAppSpreadsheet(activeToken);
        saveSheetId(user.email, created.spreadsheetId);
        setSpreadsheetId(created.spreadsheetId);
        setSpreadsheetTitle(created.title);
        setSpreadsheetUrl(created.spreadsheetUrl);
        setSheetIds(created.sheetIds);
        await loadFromSheet(activeToken, created.spreadsheetId, true);
        showToast('Đã tạo và kết nối Google Sheet mới.');
      },
    });
  };

  const requestConnectExistingSheet = (targetId: string) => {
    if (!user) return;
    setConfirmDialog({
      title: 'Kết nối với Google Sheet đã chọn?',
      description:
        'Ứng dụng sẽ kiểm tra bảng tính này và tự động bổ sung các tab ThuChi, CongViec, MucTieu, TaiKhoan nếu chưa có (không xóa dữ liệu hiện có).',
      confirmLabel: 'Xác nhận kết nối',
      details: [`Spreadsheet ID: ${targetId}`],
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;
        const info = await ensureSpreadsheetTabs(activeToken, targetId);
        saveSheetId(user.email, info.spreadsheetId);
        setSpreadsheetId(info.spreadsheetId);
        setSpreadsheetTitle(info.title);
        setSpreadsheetUrl(info.spreadsheetUrl);
        setSheetIds(info.sheetIds);
        await loadFromSheet(activeToken, info.spreadsheetId, true);
        showToast('Đã kết nối và đồng bộ Google Sheet.');
      },
    });
  };

  // --- Confirmed Finance Mutations ---
  const requestSaveTransaction = (
    tx: Omit<Transaction, 'rowIndex'>,
    existing?: Transaction
  ) => {
    if (!spreadsheetId) return;
    const sign = tx.type === 'income' ? '+' : '-';
    const typeLabel = tx.type === 'income' ? 'Thu nhập' : 'Chi tiêu';

    setConfirmDialog({
      title: existing ? 'Cập nhật giao dịch trên Google Sheet?' : 'Thêm giao dịch vào Google Sheet?',
      description: existing
        ? `Cập nhật dòng ${existing.rowIndex} trong tab ${TAB_NAMES.FINANCE} của bảng tính "${spreadsheetTitle}".`
        : `Thêm một dòng mới vào tab ${TAB_NAMES.FINANCE} của bảng tính "${spreadsheetTitle}".`,
      confirmLabel: existing ? 'Xác nhận cập nhật' : 'Xác nhận lưu',
      details: [
        `${typeLabel}: ${sign}${formatVnd(tx.amount)} (${tx.category})`,
        `Ngày: ${tx.date} · ${tx.paymentMethod}${tx.note ? ` · ${tx.note}` : ''}`,
      ],
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;
        if (existing) {
          const updatedTx: Transaction = { ...tx, rowIndex: existing.rowIndex };
          await updateTransactionInSheet(activeToken, spreadsheetId, updatedTx);
          const nextTransactions = upsertRowItem(workspaceRef.current.transactions, updatedTx);
          setTransactions(nextTransactions);
          persistLocalSnapshot({ transactions: nextTransactions });
        } else {
          const insertedRow = await appendTransactionToSheet(activeToken, spreadsheetId, tx);
          if (insertedRow && insertedRow > 1) {
            const nextTransactions = upsertRowItem(workspaceRef.current.transactions, {
              ...tx,
              rowIndex: insertedRow,
            });
            setTransactions(nextTransactions);
            persistLocalSnapshot({ transactions: nextTransactions });
          } else {
            await loadFromSheet(activeToken, spreadsheetId, false, { includeCalendar: false });
          }
        }
        showToast(existing ? 'Đã cập nhật giao dịch lên Google Sheet.' : 'Đã thêm giao dịch vào Google Sheet.');
      },
    });
  };

  const requestDeleteTransaction = (tx: Transaction) => {
    if (!spreadsheetId) return;
    const sheetId = sheetIds.ThuChi;
    if (typeof sheetId !== 'number') {
      setSyncError('Không tìm thấy mã trang tính ThuChi. Vui lòng nhấn Đồng bộ lại.');
      return;
    }

    setConfirmDialog({
      title: 'Xóa giao dịch khỏi Google Sheet?',
      description: `Thao tác này sẽ xóa vĩnh viễn dòng ${tx.rowIndex} trong tab ${TAB_NAMES.FINANCE} và không thể hoàn tác.`,
      confirmLabel: 'Xóa khỏi Sheet',
      variant: 'danger',
      details: [
        `${tx.type === 'income' ? 'Thu' : 'Chi'}: ${formatVnd(tx.amount)} · ${tx.category}`,
        `Ngày: ${tx.date}${tx.note ? ` · ${tx.note}` : ''}`,
      ],
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;
        await deleteSheetRow(activeToken, spreadsheetId, sheetId, tx.rowIndex);
        const nextTransactions = applyRowDeletionShift(
          workspaceRef.current.transactions,
          tx.rowIndex
        );
        setTransactions(nextTransactions);
        persistLocalSnapshot({ transactions: nextTransactions });
        showToast('Đã xóa giao dịch khỏi Google Sheet.');
      },
    });
  };

  const requestImportTransactions = (items: Array<Omit<Transaction, 'rowIndex'>>) => {
    if (!spreadsheetId || items.length === 0) return;
    let totalIncome = 0;
    let totalExpense = 0;
    for (const item of items) {
      if (item.type === 'income') totalIncome += item.amount;
      else totalExpense += item.amount;
    }

    setConfirmDialog({
      title: `Nhập ${items.length} khoản thu chi vào Google Sheet?`,
      description: `Ứng dụng sẽ thêm ${items.length} dòng mới vào tab ${TAB_NAMES.FINANCE} trong bảng tính "${spreadsheetTitle}" trong một lượt ghi an toàn.`,
      confirmLabel: `Xác nhận nhập (${items.length})`,
      details: [
        `Tổng số dòng hợp lệ: ${items.length} giao dịch`,
        `Tổng thu: +${formatVnd(totalIncome)} · Tổng chi: -${formatVnd(totalExpense)}`,
      ],
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;
        await appendTransactionsBatchToSheet(activeToken, spreadsheetId, items);
        await loadFromSheet(activeToken, spreadsheetId, false, { includeCalendar: false });
        showToast(`Đã nhập ${items.length} khoản thu chi vào Google Sheet.`);
      },
    });
  };

  // --- Confirmed Debt Ledger ("Sổ Vay Nợ") Mutations (VayNo & LichSuTraNo) ---
  const handleInitAndSyncSheets = async () => {
    if (!spreadsheetId) return;
    const activeToken = await ensureActiveToken();
    if (!activeToken) return;
    invalidateSpreadsheetMetaCache(spreadsheetId);
    invalidateGoogleCalendarCache();
    await loadFromSheet(activeToken, spreadsheetId, false, {
      forceVerifyTabs: true,
      includeCalendar: true,
    });
    showToast('Đã cấu hình đủ 6 tab (gồm VayNo & LichSuTraNo) và đồng bộ Google Sheet.');
  };

  const requestSaveDebt = (debt: Omit<DebtRecord, 'rowIndex'>, existing?: DebtRecord) => {
    if (!spreadsheetId) return;
    setConfirmDialog({
      title: existing
        ? 'Cập nhật khoản vay trên Google Sheet?'
        : 'Thêm khoản vay vào tab VayNo?',
      description: existing
        ? `Cập nhật dòng ${existing.rowIndex} trong tab ${TAB_NAMES.DEBTS} của "${spreadsheetTitle}".`
        : `Thêm khoản vay mới vào tab ${TAB_NAMES.DEBTS} trên Google Sheet (không gộp vào Thu nhập thực).`,
      confirmLabel: existing ? 'Xác nhận cập nhật' : 'Lưu vào VayNo',
      details: [
        `Khoản vay: ${debt.tenKhoanVay} · Chủ nợ: ${debt.chuNo}`,
        `Tổng vay: ${formatVnd(debt.tongVay)} · Đã trả: ${formatVnd(debt.daTra)} · Còn lại: ${formatVnd(debt.conLai)}`,
      ],
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;
        if (!hasAllRequiredSheetIds(workspaceRef.current.sheetIds)) {
          const info = await ensureSpreadsheetTabs(activeToken, spreadsheetId);
          setSheetIds(info.sheetIds);
        }
        if (existing) {
          const updatedDebt: DebtRecord = { ...debt, rowIndex: existing.rowIndex };
          await updateDebtInSheet(activeToken, spreadsheetId, updatedDebt);
          const nextDebts = upsertRowItem(workspaceRef.current.debts, updatedDebt);
          setDebts(nextDebts);
          persistLocalSnapshot({ debts: nextDebts });
        } else {
          const insertedRow = await appendDebtToSheet(activeToken, spreadsheetId, debt);
          if (insertedRow && insertedRow > 1) {
            const nextDebts = upsertRowItem(workspaceRef.current.debts, {
              ...debt,
              rowIndex: insertedRow,
            });
            setDebts(nextDebts);
            persistLocalSnapshot({ debts: nextDebts });
          } else {
            await loadFromSheet(activeToken, spreadsheetId, false, { includeCalendar: false });
          }
        }
        showToast(
          existing
            ? 'Đã cập nhật khoản vay trên tab VayNo.'
            : 'Đã lưu khoản vay mới vào tab VayNo.'
        );
      },
    });
  };

  const requestDeleteDebt = (debt: DebtRecord) => {
    if (!spreadsheetId) return;
    const sheetId = sheetIds.VayNo;
    if (typeof sheetId !== 'number') {
      setSyncError('Chưa có mã trang tính VayNo. Vui lòng nhấn "Cấu hình / Đồng bộ lại Sheet".');
      return;
    }

    setConfirmDialog({
      title: 'Xóa khoản vay khỏi Google Sheet?',
      description: `Thao tác này sẽ xóa vĩnh viễn dòng ${debt.rowIndex} trong tab ${TAB_NAMES.DEBTS} và không thể hoàn tác.`,
      confirmLabel: 'Xóa khoản vay',
      variant: 'danger',
      details: [
        `Khoản vay: ${debt.tenKhoanVay} (${debt.chuNo})`,
        `Tổng vay: ${formatVnd(debt.tongVay)} · Còn lại: ${formatVnd(debt.conLai)}`,
      ],
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;
        await deleteSheetRow(activeToken, spreadsheetId, sheetId, debt.rowIndex);
        const nextDebts = applyRowDeletionShift(workspaceRef.current.debts, debt.rowIndex);
        setDebts(nextDebts);
        persistLocalSnapshot({ debts: nextDebts });
        showToast('Đã xóa khoản vay khỏi Google Sheet.');
      },
    });
  };

  const requestRecordDebtRepayment = (payload: RecordRepaymentPayload) => {
    if (!spreadsheetId) return;
    const preview = computeRepaymentPreview(payload.debt, payload.paymentAmount);

    const details = [
      `Khoản vay: ${payload.debt.tenKhoanVay} (${payload.debt.chuNo})`,
      `Trả kỳ này: ${formatVnd(payload.paymentAmount)} · Ngày ${payload.ngayTra} (${payload.phuongThuc})`,
      `Sau kỳ này → Đã trả: ${formatVnd(preview.nextPaid)} | Còn lại: ${formatVnd(preview.nextRemaining)}${
        preview.willSettle ? ' (Đã tất toán)' : ''
      }`,
      payload.recordInThuChi
        ? `Ghi thêm 1 khoản Chi "${payload.expenseCategory}" vào tab ${TAB_NAMES.FINANCE}`
        : `Không ghi thêm vào tab ${TAB_NAMES.FINANCE}`,
    ];

    setConfirmDialog({
      title: 'Xác nhận ghi nhận trả nợ lên Google Sheet?',
      description: `Ứng dụng sẽ ghi 1 dòng vào tab ${TAB_NAMES.DEBT_HISTORY}, cập nhật tiến độ trên tab ${TAB_NAMES.DEBTS}${
        payload.recordInThuChi ? ` và ghi 1 khoản chi vào tab ${TAB_NAMES.FINANCE}` : ''
      }.`,
      confirmLabel: 'Xác nhận trả',
      details,
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;
        if (!hasAllRequiredSheetIds(workspaceRef.current.sheetIds)) {
          const info = await ensureSpreadsheetTabs(activeToken, spreadsheetId);
          setSheetIds(info.sheetIds);
        }

        const updatedDebt: DebtRecord = {
          ...payload.debt,
          daTra: preview.nextPaid,
          conLai: preview.nextRemaining,
          trangThai: preview.nextStatus,
        };

        const repaymentNote =
          payload.ghiChu || `Trả nợ ${payload.debt.tenKhoanVay}`;

        const repayment: Omit<DebtRepayment, 'rowIndex'> = {
          id: createItemId('tn'),
          vayId: payload.debt.id,
          ngayTra: payload.ngayTra,
          soTien: payload.paymentAmount,
          phuongThuc: payload.phuongThuc,
          ghiChu: repaymentNote,
          daGhiThuChi: payload.recordInThuChi,
        };

        const expenseTransaction: Omit<Transaction, 'rowIndex'> | undefined =
          payload.recordInThuChi
            ? {
                id: createItemId('tc'),
                date: payload.ngayTra,
                type: 'expense',
                category: payload.expenseCategory,
                amount: payload.paymentAmount,
                note: payload.ghiChu
                  ? `Trả nợ ${payload.debt.tenKhoanVay}: ${payload.ghiChu}`
                  : `Trả nợ ${payload.debt.tenKhoanVay} (${payload.debt.chuNo})`,
                paymentMethod: payload.phuongThuc,
                updatedAt: new Date().toISOString(),
              }
            : undefined;

        const { repaymentRowIndex, expenseRowIndex } = await recordDebtRepaymentInSheet(
          activeToken,
          spreadsheetId,
          {
            updatedDebt,
            repayment,
            expenseTransaction,
          }
        );

        const nextDebts = upsertRowItem(workspaceRef.current.debts, updatedDebt);
        const nextRepayments =
          repaymentRowIndex && repaymentRowIndex > 1
            ? upsertRowItem(workspaceRef.current.debtRepayments, {
                ...repayment,
                rowIndex: repaymentRowIndex,
              })
            : workspaceRef.current.debtRepayments;
        const nextTransactions =
          expenseTransaction && expenseRowIndex && expenseRowIndex > 1
            ? upsertRowItem(workspaceRef.current.transactions, {
                ...expenseTransaction,
                rowIndex: expenseRowIndex,
              })
            : workspaceRef.current.transactions;

        setDebts(nextDebts);
        setDebtRepayments(nextRepayments);
        setTransactions(nextTransactions);
        persistLocalSnapshot({
          debts: nextDebts,
          debtRepayments: nextRepayments,
          transactions: nextTransactions,
        });

        if (!repaymentRowIndex || (expenseTransaction && !expenseRowIndex)) {
          void loadFromSheet(activeToken, spreadsheetId, false, { includeCalendar: false });
        }

        showToast(
          preview.willSettle
            ? `Chúc mừng! Đã tất toán "${payload.debt.tenKhoanVay}" và đồng bộ Sheet.`
            : 'Đã ghi nhận trả nợ và đồng bộ Google Sheet.'
        );
      },
    });
  };

  const requestImportDebts = (items: Array<Omit<DebtRecord, 'rowIndex'>>) => {
    if (!spreadsheetId || items.length === 0) return;
    const totalPrincipal = items.reduce((acc, d) => acc + d.tongVay, 0);
    const totalRemaining = items.reduce((acc, d) => acc + d.conLai, 0);

    setConfirmDialog({
      title: `Tải ${items.length} khoản vay lên Google Sheet?`,
      description: `Ứng dụng sẽ thêm ${items.length} dòng mới vào tab ${TAB_NAMES.DEBTS} trong bảng tính "${spreadsheetTitle}" trong một lượt ghi an toàn.`,
      confirmLabel: `Xác nhận tải lên (${items.length})`,
      details: [
        `Tổng số dòng hợp lệ: ${items.length} khoản vay`,
        `Tổng nợ gốc: ${formatVnd(totalPrincipal)} · Còn lại: ${formatVnd(totalRemaining)}`,
      ],
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;
        if (!hasAllRequiredSheetIds(workspaceRef.current.sheetIds)) {
          const info = await ensureSpreadsheetTabs(activeToken, spreadsheetId);
          setSheetIds(info.sheetIds);
        }
        await appendDebtsBatchToSheet(activeToken, spreadsheetId, items);
        await loadFromSheet(activeToken, spreadsheetId, false, { includeCalendar: false });
        showToast(`Đã tải ${items.length} khoản vay lên Google Sheet.`);
      },
    });
  };

  const requestImportTasks = (items: Array<Omit<CalendarTask, 'rowIndex'>>) => {
    if (!spreadsheetId || items.length === 0) return;
    const dates = items.map((t) => t.date).sort();
    const dateRange =
      dates.length > 1 && dates[0] !== dates[dates.length - 1]
        ? `${dates[0]} → ${dates[dates.length - 1]}`
        : dates[0] || '';

    setConfirmDialog({
      title: `Tải ${items.length} công việc lên Google Sheet?`,
      description: `Ứng dụng sẽ thêm ${items.length} dòng mới vào tab ${TAB_NAMES.CALENDAR} trong bảng tính "${spreadsheetTitle}" trong một lượt ghi an toàn.`,
      confirmLabel: `Xác nhận tải lên (${items.length})`,
      details: [
        `Tổng số dòng hợp lệ: ${items.length} công việc`,
        dateRange ? `Khoảng thời gian: ${dateRange}` : 'Đồng bộ trực tiếp vào tab CongViec',
      ],
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;
        await appendTasksBatchToSheet(activeToken, spreadsheetId, items);
        await loadFromSheet(activeToken, spreadsheetId, false, { includeCalendar: false });
        showToast(`Đã tải ${items.length} công việc lên Google Sheet.`);
      },
    });
  };

  const requestImportGoals = (items: Array<Omit<PersonalGoal, 'rowIndex'>>) => {
    if (!spreadsheetId || items.length === 0) return;
    const activeCount = items.filter((g) => g.status === 'active').length;

    setConfirmDialog({
      title: `Tải ${items.length} mục tiêu lên Google Sheet?`,
      description: `Ứng dụng sẽ thêm ${items.length} dòng mới vào tab ${TAB_NAMES.GOALS} trong bảng tính "${spreadsheetTitle}" trong một lượt ghi an toàn.`,
      confirmLabel: `Xác nhận tải lên (${items.length})`,
      details: [
        `Tổng số dòng hợp lệ: ${items.length} mục tiêu`,
        `Đang thực hiện: ${activeCount} · Khác: ${items.length - activeCount}`,
      ],
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;
        await appendGoalsBatchToSheet(activeToken, spreadsheetId, items);
        await loadFromSheet(activeToken, spreadsheetId, false, { includeCalendar: false });
        showToast(`Đã tải ${items.length} mục tiêu lên Google Sheet.`);
      },
    });
  };

  // --- Confirmed Calendar Task Mutations (2-Way Google Sheets + Google Calendar) ---
  const requestSaveTask = (
    task: Omit<CalendarTask, 'rowIndex'>,
    existing?: CalendarTask,
    syncToGoogleCalendar = calendarSyncEnabled
  ) => {
    if (!spreadsheetId) return;
    const willSyncGCal = Boolean(syncToGoogleCalendar && !calendarPermissionNeeded);
    const isNativeGCalOnly = Boolean(existing && existing.rowIndex === 0 && existing.googleEventId);
    const targetDesc = isNativeGCalOnly
      ? `Cập nhật sự kiện trên Google Calendar và lưu liên kết vào tab ${TAB_NAMES.CALENDAR} của "${spreadsheetTitle}".`
      : existing
      ? willSyncGCal
        ? `Cập nhật dòng ${existing.rowIndex} trong tab ${TAB_NAMES.CALENDAR} và đồng bộ lên Google Calendar.`
        : `Cập nhật dòng ${existing.rowIndex} trong tab ${TAB_NAMES.CALENDAR} của bảng tính "${spreadsheetTitle}".`
      : willSyncGCal
      ? `Thêm công việc mới vào tab ${TAB_NAMES.CALENDAR} và tạo sự kiện tương ứng trên Google Calendar.`
      : `Thêm công việc mới vào tab ${TAB_NAMES.CALENDAR} của bảng tính "${spreadsheetTitle}".`;

    setConfirmDialog({
      title: existing
        ? willSyncGCal
          ? 'Cập nhật lịch trên Sheet & Google Calendar?'
          : 'Cập nhật công việc trên Google Sheet?'
        : willSyncGCal
        ? 'Lưu lịch vào Sheet & Google Calendar?'
        : 'Thêm công việc vào Google Sheet?',
      description: targetDesc,
      confirmLabel: existing ? 'Xác nhận cập nhật' : 'Xác nhận lưu',
      details: [
        `Công việc: ${task.title}`,
        `Thời gian: ${task.date} · ${
          task.allDay ? 'Cả ngày' : `${task.startTime} – ${task.endTime}`
        }`,
        `Đồng bộ Google Calendar: ${willSyncGCal ? 'Có (Lịch chính)' : 'Không'}`,
      ],
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;

        let resolvedEventId = task.googleEventId ?? existing?.googleEventId;
        let calendarSyncSkippedByPerm = false;

        if (willSyncGCal) {
          try {
            if (resolvedEventId) {
              const updatedEv = await updateGoogleCalendarEvent(
                activeToken,
                resolvedEventId,
                task
              );
              resolvedEventId = updatedEv.id || resolvedEventId;
            } else {
              const createdEv = await createGoogleCalendarEvent(activeToken, task);
              resolvedEventId = createdEv.id;
            }
          } catch (err) {
            if (err instanceof CalendarPermissionError) {
              setCalendarPermissionNeeded(true);
              calendarSyncSkippedByPerm = true;
            } else {
              throw err;
            }
          }
        }

        const taskToSave: Omit<CalendarTask, 'rowIndex'> = {
          ...task,
          googleEventId: resolvedEventId,
        };

        if (existing && existing.rowIndex > 0) {
          const updatedTask: CalendarTask = {
            ...taskToSave,
            rowIndex: existing.rowIndex,
          };
          await updateTaskInSheet(activeToken, spreadsheetId, updatedTask);
          const nextTasks = upsertRowItem(workspaceRef.current.tasks, updatedTask);
          setTasks(nextTasks);
          persistLocalSnapshot({ tasks: nextTasks });
        } else {
          const draftTask: Omit<CalendarTask, 'rowIndex'> = {
            ...taskToSave,
            id: taskToSave.id.startsWith('gcal_') ? createItemId('cv') : taskToSave.id,
          };
          const insertedRow = await appendTaskToSheet(activeToken, spreadsheetId, draftTask);
          if (insertedRow && insertedRow > 1) {
            const nextTasks = upsertRowItem(workspaceRef.current.tasks, {
              ...draftTask,
              rowIndex: insertedRow,
            });
            setTasks(nextTasks);
            persistLocalSnapshot({ tasks: nextTasks });
          } else {
            await loadFromSheet(activeToken, spreadsheetId, false, { includeCalendar: false });
          }
        }

        if (willSyncGCal && !calendarSyncSkippedByPerm) {
          void loadGoogleCalendar(activeToken, true);
        }

        showToast(
          calendarSyncSkippedByPerm
            ? 'Đã lưu vào Sheet (cần cấp quyền Google Calendar để đồng bộ lịch).'
            : willSyncGCal
            ? existing
              ? 'Đã cập nhật lên Sheet & Google Calendar.'
              : 'Đã lưu vào Sheet & Google Calendar.'
            : existing
            ? 'Đã cập nhật lịch việc lên Google Sheet.'
            : 'Đã lưu công việc vào Google Sheet.'
        );
      },
    });
  };

  const requestToggleTaskComplete = (task: CalendarTask) => {
    if (!spreadsheetId) return;
    const nextDone = !task.completed;
    const hasSheetRow = task.rowIndex > 0;
    const hasGCalEvent = Boolean(task.googleEventId && !calendarPermissionNeeded);

    setConfirmDialog({
      title: nextDone ? 'Đánh dấu hoàn thành công việc?' : 'Mở lại công việc này?',
      description:
        hasSheetRow && hasGCalEvent
          ? `Cập nhật trạng thái hoàn thành cho dòng ${task.rowIndex} trên Google Sheet và sự kiện liên kết trên Google Calendar.`
          : hasGCalEvent
          ? 'Cập nhật trạng thái hoàn thành cho sự kiện trên Google Calendar của bạn.'
          : `Cập nhật trạng thái hoàn thành cho dòng ${task.rowIndex} trong tab ${TAB_NAMES.CALENDAR} trên Google Sheet.`,
      confirmLabel: 'Xác nhận cập nhật',
      details: [
        `Công việc: ${task.title}`,
        `Trạng thái mới: ${nextDone ? 'Đã hoàn thành' : 'Chưa hoàn thành'}`,
      ],
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;

        const updatedTask: CalendarTask = {
          ...task,
          completed: nextDone,
          updatedAt: new Date().toISOString(),
        };

        const tasksPromises: Array<Promise<unknown>> = [];
        if (hasGCalEvent && task.googleEventId) {
          tasksPromises.push(
            updateGoogleCalendarEvent(activeToken, task.googleEventId, updatedTask).catch((err) => {
              if (err instanceof CalendarPermissionError) {
                setCalendarPermissionNeeded(true);
              } else {
                throw err;
              }
            })
          );
        }

        if (hasSheetRow) {
          tasksPromises.push(updateTaskInSheet(activeToken, spreadsheetId, updatedTask));
        }

        await Promise.all(tasksPromises);

        if (hasSheetRow) {
          const nextTasks = upsertRowItem(workspaceRef.current.tasks, updatedTask);
          setTasks(nextTasks);
          persistLocalSnapshot({ tasks: nextTasks });
        }
        if (hasGCalEvent) {
          void loadGoogleCalendar(activeToken, true);
        }

        showToast(
          nextDone
            ? hasGCalEvent
              ? 'Đã hoàn thành trên Sheet & Google Calendar.'
              : 'Đã đánh dấu hoàn thành trên Sheet.'
            : 'Đã mở lại công việc.'
        );
      },
    });
  };

  const requestDeleteTask = (task: CalendarTask) => {
    if (!spreadsheetId) return;
    const hasSheetRow = task.rowIndex > 0;
    const hasGCalEvent = Boolean(task.googleEventId && !calendarPermissionNeeded);
    const sheetId = sheetIds.CongViec;

    if (hasSheetRow && typeof sheetId !== 'number') {
      setSyncError('Không tìm thấy mã trang tính CongViec. Vui lòng nhấn Đồng bộ lại.');
      return;
    }

    setConfirmDialog({
      title:
        hasSheetRow && hasGCalEvent
          ? 'Xóa công việc khỏi Sheet & Google Calendar?'
          : hasGCalEvent
          ? 'Xóa sự kiện khỏi Google Calendar?'
          : 'Xóa công việc khỏi Google Sheet?',
      description:
        hasSheetRow && hasGCalEvent
          ? `Thao tác này sẽ xóa vĩnh viễn dòng ${task.rowIndex} trong tab ${TAB_NAMES.CALENDAR} và sự kiện tương ứng trên Google Calendar.`
          : hasGCalEvent
          ? 'Thao tác này sẽ xóa vĩnh viễn sự kiện này khỏi lịch Google Calendar chính của bạn.'
          : `Thao tác này sẽ xóa vĩnh viễn dòng ${task.rowIndex} trong tab ${TAB_NAMES.CALENDAR} và không thể hoàn tác.`,
      confirmLabel: hasGCalEvent ? 'Xác nhận xóa' : 'Xóa khỏi Sheet',
      variant: 'danger',
      details: [
        `Công việc: ${task.title}`,
        `Ngày: ${task.date}${task.allDay ? ' · Cả ngày' : ` · ${task.startTime} – ${task.endTime}`}`,
      ],
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;

        const deletePromises: Array<Promise<unknown>> = [];
        if (hasGCalEvent && task.googleEventId) {
          deletePromises.push(
            deleteGoogleCalendarEvent(activeToken, task.googleEventId).catch((err) => {
              if (err instanceof CalendarPermissionError) {
                setCalendarPermissionNeeded(true);
              } else {
                throw err;
              }
            })
          );
        }

        if (hasSheetRow && typeof sheetId === 'number') {
          deletePromises.push(deleteSheetRow(activeToken, spreadsheetId, sheetId, task.rowIndex));
        }

        await Promise.all(deletePromises);

        if (hasSheetRow) {
          const nextTasks = applyRowDeletionShift(workspaceRef.current.tasks, task.rowIndex);
          setTasks(nextTasks);
          persistLocalSnapshot({ tasks: nextTasks });
        }
        if (hasGCalEvent && task.googleEventId) {
          setGoogleEvents((prev) => prev.filter((ev) => ev.id !== task.googleEventId));
        }

        showToast(
          hasSheetRow && hasGCalEvent
            ? 'Đã xóa khỏi Sheet & Google Calendar.'
            : hasGCalEvent
            ? 'Đã xóa sự kiện khỏi Google Calendar.'
            : 'Đã xóa công việc khỏi Google Sheet.'
        );
      },
    });
  };

  const requestTwoWayCalendarSync = async () => {
    if (!spreadsheetId) return;
    if (calendarPermissionNeeded) {
      await handleGrantCalendarPermission();
      return;
    }
    const activeToken = await ensureActiveToken();
    if (!activeToken) return;

    const latestEvents = await loadGoogleCalendar(activeToken);
    if (latestEvents === null) return;

    const plan = computeCalendarSyncPlan(tasks, latestEvents);
    if (plan.totalOperations === 0) {
      showToast('Lịch trên webapp và Google Calendar đã đồng bộ khớp.');
      return;
    }

    const details: string[] = [];
    if (plan.toPushToGoogle.length > 0) {
      details.push(`Đẩy lên Google Calendar: ${plan.toPushToGoogle.length} công việc mới`);
    }
    if (plan.toPullToSheet.length > 0) {
      details.push(`Tải từ Google Calendar vào Sheet: ${plan.toPullToSheet.length} sự kiện`);
    }
    if (plan.toUpdateInSheet.length > 0) {
      details.push(`Cập nhật từ Google Calendar → Sheet: ${plan.toUpdateInSheet.length} mục`);
    }
    if (plan.toUpdateInGoogle.length > 0) {
      details.push(`Cập nhật từ Sheet → Google Calendar: ${plan.toUpdateInGoogle.length} mục`);
    }

    setConfirmDialog({
      title: `Đồng bộ 2 chiều Google Calendar (${plan.totalOperations} thay đổi)?`,
      description: `Ứng dụng sẽ đồng bộ các thay đổi mới nhất giữa Google Calendar chính và tab ${TAB_NAMES.CALENDAR} trong "${spreadsheetTitle}".`,
      confirmLabel: 'Xác nhận đồng bộ',
      details,
      onConfirm: async () => {
        const freshToken = await ensureActiveToken();
        if (!freshToken) return;

        const sheetRowsToBatchUpdate: CalendarTask[] = [];

        // 1. Push unlinked Sheet tasks to Google Calendar with bounded concurrency (3x faster, quota-safe)
        let pushFailed = false;
        try {
          await runWithConcurrency(plan.toPushToGoogle, 3, async (sTask) => {
            const created = await createGoogleCalendarEvent(freshToken, sTask);
            if (sTask.rowIndex > 1) {
              sheetRowsToBatchUpdate.push({
                ...sTask,
                googleEventId: created.id,
                updatedAt: created.updated || new Date().toISOString(),
              });
            }
          });
        } catch (err) {
          pushFailed = true;
          throw err;
        } finally {
          // If a later Google Calendar call hits a transient error, still save already-created IDs in 1 batch
          if (pushFailed && sheetRowsToBatchUpdate.length > 0) {
            try {
              await updateTasksBatchInSheet(freshToken, spreadsheetId, sheetRowsToBatchUpdate);
            } catch {
              // Preserve the original Calendar error
            }
          }
        }

        // 2. Pull all native Google Calendar events into CongViec Sheet + batch-update modified Sheet rows + push Sheet->Google updates concurrently
        const syncTasks: Array<Promise<unknown>> = [];

        if (plan.toPullToSheet.length > 0) {
          const rowsToAppend: Array<Omit<CalendarTask, 'rowIndex'>> = plan.toPullToSheet.map(
            (gTask) => ({
              ...gTask,
              id: gTask.id.startsWith('gcal_') ? createItemId('cv') : gTask.id,
              updatedAt: gTask.updatedAt || new Date().toISOString(),
            })
          );
          syncTasks.push(appendTasksBatchToSheet(freshToken, spreadsheetId, rowsToAppend));
        }

        for (const { sheetTask, fromGoogle } of plan.toUpdateInSheet) {
          sheetRowsToBatchUpdate.push({
            ...sheetTask,
            title: fromGoogle.title,
            date: fromGoogle.date,
            startTime: fromGoogle.startTime,
            endTime: fromGoogle.endTime,
            allDay: fromGoogle.allDay,
            completed: fromGoogle.completed,
            note: fromGoogle.note || sheetTask.note,
            color: fromGoogle.color,
            googleEventId: fromGoogle.googleEventId,
            updatedAt: fromGoogle.updatedAt || new Date().toISOString(),
          });
        }
        if (sheetRowsToBatchUpdate.length > 0) {
          syncTasks.push(updateTasksBatchInSheet(freshToken, spreadsheetId, sheetRowsToBatchUpdate));
        }

        if (plan.toUpdateInGoogle.length > 0) {
          syncTasks.push(
            runWithConcurrency(plan.toUpdateInGoogle, 3, async ({ sheetTask, googleEventId }) => {
              await updateGoogleCalendarEvent(freshToken, googleEventId, sheetTask);
            })
          );
        }

        await Promise.all(syncTasks);

        invalidateGoogleCalendarCache();
        await loadFromSheet(freshToken, spreadsheetId, false, { includeCalendar: true });
        showToast(`Đã đồng bộ 2 chiều ${plan.totalOperations} mục với Google Calendar.`);
      },
    });
  };

  // --- Confirmed Goal Mutations ---
  const requestSaveGoal = (
    goal: Omit<PersonalGoal, 'rowIndex'>,
    existing?: PersonalGoal
  ) => {
    if (!spreadsheetId) return;
    setConfirmDialog({
      title: existing ? 'Cập nhật mục tiêu trên Google Sheet?' : 'Thêm mục tiêu vào Google Sheet?',
      description: existing
        ? `Cập nhật dòng ${existing.rowIndex} trong tab ${TAB_NAMES.GOALS} của bảng tính "${spreadsheetTitle}".`
        : `Thêm mục tiêu mới vào tab ${TAB_NAMES.GOALS} của bảng tính "${spreadsheetTitle}".`,
      confirmLabel: existing ? 'Xác nhận cập nhật' : 'Xác nhận lưu',
      details: [
        `Mục tiêu: ${goal.title} (${goal.category})`,
        `Tiến độ: ${goal.currentValue} / ${goal.targetValue} ${goal.unit}`,
      ],
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;
        if (existing) {
          const updatedGoal: PersonalGoal = { ...goal, rowIndex: existing.rowIndex };
          await updateGoalInSheet(activeToken, spreadsheetId, updatedGoal);
          const nextGoals = upsertRowItem(workspaceRef.current.goals, updatedGoal);
          setGoals(nextGoals);
          persistLocalSnapshot({ goals: nextGoals });
        } else {
          const insertedRow = await appendGoalToSheet(activeToken, spreadsheetId, goal);
          if (insertedRow && insertedRow > 1) {
            const nextGoals = upsertRowItem(workspaceRef.current.goals, {
              ...goal,
              rowIndex: insertedRow,
            });
            setGoals(nextGoals);
            persistLocalSnapshot({ goals: nextGoals });
          } else {
            await loadFromSheet(activeToken, spreadsheetId, false, { includeCalendar: false });
          }
        }
        showToast(existing ? 'Đã cập nhật mục tiêu lên Google Sheet.' : 'Đã thêm mục tiêu vào Google Sheet.');
      },
    });
  };

  const requestQuickIncrementGoal = (goal: PersonalGoal, delta: number) => {
    if (!spreadsheetId) return;
    const nextValue = Math.min(goal.targetValue, goal.currentValue + delta);
    const nextStatus = nextValue >= goal.targetValue ? 'completed' : goal.status;

    setConfirmDialog({
      title: 'Cập nhật tiến độ mục tiêu trên Google Sheet?',
      description: `Tăng tiến độ cho dòng ${goal.rowIndex} trong tab ${TAB_NAMES.GOALS}.`,
      confirmLabel: 'Xác nhận cập nhật',
      details: [
        `Mục tiêu: ${goal.title}`,
        `Thay đổi: ${goal.currentValue} → ${nextValue} / ${goal.targetValue} ${goal.unit}`,
      ],
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;
        const updatedGoal: PersonalGoal = {
          ...goal,
          currentValue: nextValue,
          status: nextStatus,
          updatedAt: new Date().toISOString(),
        };
        await updateGoalInSheet(activeToken, spreadsheetId, updatedGoal);
        const nextGoals = upsertRowItem(workspaceRef.current.goals, updatedGoal);
        setGoals(nextGoals);
        persistLocalSnapshot({ goals: nextGoals });
        showToast('Đã cập nhật tiến độ mục tiêu lên Google Sheet.');
      },
    });
  };

  const requestDeleteGoal = (goal: PersonalGoal) => {
    if (!spreadsheetId) return;
    const sheetId = sheetIds.MucTieu;
    if (typeof sheetId !== 'number') {
      setSyncError('Không tìm thấy mã trang tính MucTieu. Vui lòng nhấn Đồng bộ lại.');
      return;
    }

    setConfirmDialog({
      title: 'Xóa mục tiêu khỏi Google Sheet?',
      description: `Thao tác này sẽ xóa vĩnh viễn dòng ${goal.rowIndex} trong tab ${TAB_NAMES.GOALS} và không thể hoàn tác.`,
      confirmLabel: 'Xóa khỏi Sheet',
      variant: 'danger',
      details: [
        `Mục tiêu: ${goal.title}`,
        `Tiến độ hiện tại: ${goal.currentValue} / ${goal.targetValue} ${goal.unit}`,
      ],
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;
        await deleteSheetRow(activeToken, spreadsheetId, sheetId, goal.rowIndex);
        const nextGoals = applyRowDeletionShift(workspaceRef.current.goals, goal.rowIndex);
        setGoals(nextGoals);
        persistLocalSnapshot({ goals: nextGoals });
        showToast('Đã xóa mục tiêu khỏi Google Sheet.');
      },
    });
  };

  // --- Confirmed Account Profile Mutations ---
  const requestSaveAccountProfile = (nextProfile: AccountProfile) => {
    if (!spreadsheetId) return;
    const defaultTabLabels: Record<AccountProfile['defaultTab'], string> = {
      calendar: 'Lịch công việc',
      finance: 'Thu chi cá nhân',
      goals: 'Mục tiêu cá nhân',
    };

    setConfirmDialog({
      title: 'Lưu cấu hình tài khoản lên Google Sheet?',
      description: `Cập nhật hồ sơ cá nhân và tùy chỉnh ứng dụng trong tab ${TAB_NAMES.ACCOUNT} của bảng tính "${spreadsheetTitle}".`,
      confirmLabel: 'Xác nhận lưu',
      details: [
        `Tên hiển thị: ${nextProfile.displayName || user?.displayName || 'Mặc định theo Google'}`,
        `Hạn mức chi tháng: ${
          nextProfile.monthlyBudget > 0 ? formatVnd(nextProfile.monthlyBudget) : 'Không giới hạn'
        } · Mặc định: ${defaultTabLabels[nextProfile.defaultTab]}`,
        `Nguồn tiền (${nextProfile.wallets.length}): ${nextProfile.wallets.join(', ')}`,
      ],
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;
        await saveAccountProfileToSheet(activeToken, spreadsheetId, nextProfile);
        setAccountProfile(nextProfile);
        persistLocalSnapshot({ accountProfile: nextProfile });
        showToast('Đã lưu cấu hình tài khoản lên Google Sheet.');
      },
    });
  };

  const requestSaveEmergencyFundSettings = (settings: EmergencyFundSettings) => {
    if (!spreadsheetId) return;
    const nextProfile: AccountProfile = {
      ...accountProfile,
      emergencyFundInitialBalance: settings.emergencyFundInitialBalance,
      manualEssentialMonthly: settings.manualEssentialMonthly,
      useManualEssentialMonthly: settings.useManualEssentialMonthly,
      updatedAt: new Date().toISOString(),
    };

    setConfirmDialog({
      title: 'Lưu cài đặt Quỹ dự phòng lên Google Sheet?',
      description: `Cập nhật số dư gốc Quỹ dự phòng và mức chi thiết yếu vào tab ${TAB_NAMES.ACCOUNT} của bảng tính "${spreadsheetTitle}".`,
      confirmLabel: 'Xác nhận lưu',
      details: [
        `Số dư gốc ban đầu: ${formatVnd(settings.emergencyFundInitialBalance)}`,
        settings.useManualEssentialMonthly && settings.manualEssentialMonthly > 0
          ? `Chi thiết yếu/tháng (nhập tay): ${formatVnd(settings.manualEssentialMonthly)}`
          : 'Chi thiết yếu/tháng: Tự động tính trung bình các danh mục sinh tồn',
      ],
      onConfirm: async () => {
        const activeToken = await ensureActiveToken();
        if (!activeToken) return;
        await saveAccountProfileToSheet(activeToken, spreadsheetId, nextProfile);
        setAccountProfile(nextProfile);
        persistLocalSnapshot({ accountProfile: nextProfile });
        showToast('Đã lưu Quỹ dự phòng lên Google Sheet.');
      },
    });
  };

  // --- Render Gates ---
  if (isCheckingAuth) {
    return (
      <div className="min-h-dvh bg-slate-50 flex flex-col items-center justify-center gap-3 p-6">
        <Loader2 className="h-7 w-7 animate-spin text-blue-700" />
        <p className="text-sm font-medium text-slate-600">Đang kiểm tra kết nối Google...</p>
      </div>
    );
  }

  if (needsAuth || !user || (!token && !spreadsheetId)) {
    return (
      <>
        <SignedOutLanding
          onSignIn={() => void handleLogin(false)}
          onSwitchAccount={user ? () => void handleLogin(true) : undefined}
          returningUserEmail={user?.email ?? null}
          isSigningIn={isLoggingIn}
          notice={authNotice}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (isDiscoveringSheet) {
    return (
      <div className="min-h-dvh bg-slate-50 flex flex-col items-center justify-center gap-4 p-6 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-blue-700" />
        <p className="text-sm font-medium text-slate-700">
          Đang tìm Google Sheet cá nhân trong Drive của bạn...
        </p>
        <button
          type="button"
          onClick={() => {
            setHasDiscoveredSheet(true);
            setIsDiscoveringSheet(false);
          }}
          className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 transition-colors"
        >
          Tự tạo hoặc chọn Google Sheet ngay
        </button>
      </div>
    );
  }

  if (!spreadsheetId) {
    return (
      <>
        <Suspense
          fallback={
            <div className="min-h-dvh bg-slate-50 flex flex-col items-center justify-center gap-3 p-6">
              <Loader2 className="h-7 w-7 animate-spin text-blue-700" />
              <p className="text-sm font-medium text-slate-600">Đang chuẩn bị giao diện thiết lập...</p>
            </div>
          }
        >
          <SheetSetupScreen
            userEmail={user.email || ''}
            userName={user.displayName || ''}
            driveFiles={driveFiles}
            isBusy={isMutating}
            error={syncError}
            onCreateNewSheet={requestCreateNewSheet}
            onConnectExistingSheet={requestConnectExistingSheet}
            onSignOut={handleSignOut}
          />
        </Suspense>
        <ConfirmActionDialog
          dialog={confirmDialog}
          isBusy={isMutating}
          onClose={() => setConfirmDialog(null)}
          onExecute={executeConfirmedAction}
        />
        <OfflineIndicator />
      </>
    );
  }

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    pageTitle: string;
    icon: NsIconName;
  }> = [
    { id: 'calendar', label: 'Lịch việc', pageTitle: 'Lịch công việc', icon: 'calendar-days' },
    { id: 'finance', label: 'Thu chi', pageTitle: 'Thu chi cá nhân', icon: 'wallet' },
    { id: 'goals', label: 'Mục tiêu', pageTitle: 'Mục tiêu cá nhân', icon: 'target' },
    { id: 'sync', label: 'Đồng bộ', pageTitle: 'Đồng bộ Google Sheets', icon: 'refresh-cw' },
    { id: 'account', label: 'Tài khoản', pageTitle: 'Quản lý tài khoản', icon: 'user-round' },
  ];

  const activeNav = navItems.find((item) => item.id === activeTab) ?? navItems[0];

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Compact Left Navigation Sidebar */}
      <aside className="hidden lg:flex lg:w-52 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="h-12 px-3 flex items-center gap-2 border-b border-slate-100">
          <img
            src={`${import.meta.env.BASE_URL}assets/aistudio/navbar-logo-2x_11117baa.png`}
            alt="PLH-Marty"
            referrerPolicy="no-referrer"
            className="h-7 w-auto object-contain shrink-0"
          />
          <span className="font-display text-sm font-extrabold tracking-tight text-slate-900 whitespace-nowrap">
            PLH-Marty
          </span>
        </div>

        <nav className="flex-1 p-2 space-y-0.5" aria-label="Điều hướng chính">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => preloadTabChunk(item.id)}
                onFocus={() => preloadTabChunk(item.id)}
                onClick={() => handleSelectTab(item.id)}
                className={`w-full min-h-[34px] px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors ${
                  isActive
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <NsIcon name={item.icon} className="h-4 w-4" />
                <span className="whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-2 border-t border-slate-100 space-y-1.5">
          <button
            type="button"
            onClick={() => void handleManualSync()}
            disabled={isSyncing || isLoggingIn}
            className="w-full min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
          >
            <NsIcon
              name="refresh-cw"
              className={`h-3.5 w-3.5 ${isSyncing || isLoggingIn ? 'animate-spin text-blue-700' : ''}`}
            />
            {isSyncing ? 'Đang đồng bộ...' : token ? 'Đồng bộ 2 chiều' : 'Kết nối lại Sheet'}
          </button>

          {spreadsheetUrl && (
            <div className="grid grid-cols-2 gap-1">
              <a
                href={spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[28px] px-2 py-1 rounded-md text-[11px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
              >
                Sheet
                <NsIcon name="external-link" className="h-3 w-3" />
              </a>
              <a
                href="https://drive.google.com/drive/my-drive"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[28px] px-2 py-1 rounded-md text-[11px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
              >
                <FolderOpen className="h-3 w-3 text-blue-700" />
                Drive
              </a>
            </div>
          )}

          <PWAInstallButton variant="sidebar" />

          <p className="text-[10px] text-slate-400 text-center truncate px-1">
            {accountProfile.displayName || user.displayName || user.email}
            {lastSyncedAt ? ` · ${lastSyncedAt}` : ''}
          </p>
        </div>
      </aside>

      {/* Mobile Ultra-Slim Sticky Top Bar (38px height — total sticky with 46px bottom nav = 84px < 10% viewport) */}
      <header className="lg:hidden sticky top-0 z-30 h-[38px] bg-white/95 backdrop-blur-md border-b border-slate-200 px-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <img
            src={`${import.meta.env.BASE_URL}assets/aistudio/navbar-logo-2x_11117baa.png`}
            alt="PLH-Marty"
            referrerPolicy="no-referrer"
            className="h-5 w-auto object-contain shrink-0"
          />
          <h1 className="font-display text-[13px] font-extrabold text-slate-900 truncate">
            {activeNav.pageTitle}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void handleManualSync()}
          disabled={isSyncing || isLoggingIn}
          aria-label="Đồng bộ dữ liệu 2 chiều với Google Sheets"
          className={`min-h-[26px] px-2 py-0.5 rounded-md text-[10.5px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-60 transition-colors ${
            token
              ? 'bg-slate-100 hover:bg-slate-200 text-slate-800'
              : 'bg-blue-700 hover:bg-blue-800 text-white'
          }`}
        >
          <NsIcon
            name="refresh-cw"
            className={`h-3 w-3 ${isSyncing || isLoggingIn ? 'animate-spin' : ''}`}
          />
          {token ? 'Đồng bộ' : 'Kết nối lại'}
        </button>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-52 pb-[52px] lg:pb-6">
        <div className="mx-auto max-w-7xl px-1.5 sm:px-4 py-1.5 sm:py-3 space-y-1.5 sm:space-y-2.5">
          {/* Desktop Ultra-Slim Page Heading */}
          <div className="hidden lg:flex items-baseline justify-between gap-3 border-b border-slate-200/80 pb-1.5">
            <h1 className="font-display text-base font-extrabold text-slate-900">
              {activeNav.pageTitle}
            </h1>
            <p className="text-[11px] text-slate-500">
              {spreadsheetTitle}
              {lastSyncedAt && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="tabular-nums">Cập nhật {lastSyncedAt}</span>
                </>
              )}
            </p>
          </div>

          {/* Inline 1-tap same-account reconnect banner when returning from phone home screen */}
          {!token && (
            <div
              role="status"
              className="rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] text-blue-950"
            >
              <span className="leading-snug min-w-0 truncate">
                Bản lưu gần nhất ({user.email}) · Chạm để đồng bộ lại.
              </span>
              <button
                type="button"
                onClick={() => void handleRefreshSession()}
                disabled={isLoggingIn}
                className="min-h-[26px] px-2.5 py-0.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {isLoggingIn ? 'Đang kết nối...' : 'Kết nối lại'}
              </button>
            </div>
          )}

          {syncError && (
            <div
              role="alert"
              className="rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] sm:text-xs text-rose-800"
            >
              <span>{syncError}</span>
              <button
                type="button"
                onClick={() => void handleManualSync()}
                className="min-h-[26px] px-2.5 py-0.5 rounded-md bg-white border border-rose-200 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 whitespace-nowrap shrink-0"
              >
                Thử lại
              </button>
            </div>
          )}

          <Suspense fallback={<TabViewSkeleton />}>
            {activeTab === 'calendar' && (
              <CalendarView
                tasks={mergedCalendarTasks}
                isLoading={isInitialDataLoad}
                defaultViewMode={accountProfile.defaultCalendarView}
                googleCalendarCount={googleEvents.length}
                pendingCalendarSyncCount={calendarSyncPlan.totalOperations}
                isSyncingCalendar={isSyncingCalendar}
                calendarSyncEnabled={calendarSyncEnabled}
                calendarPermissionNeeded={calendarPermissionNeeded}
                onSyncGoogleCalendar={() => void requestTwoWayCalendarSync()}
                onGrantCalendarPermission={() => void handleGrantCalendarPermission()}
                onSaveTask={requestSaveTask}
                onImportTasks={requestImportTasks}
                onToggleTaskComplete={requestToggleTaskComplete}
                onDeleteTask={requestDeleteTask}
              />
            )}

            {activeTab === 'finance' && (
              <FinanceView
                transactions={transactions}
                debts={debts}
                debtRepayments={debtRepayments}
                isLoading={isInitialDataLoad}
                isSyncing={isSyncing}
                userEmail={user.email || undefined}
                monthlyBudget={accountProfile.monthlyBudget}
                wallets={accountProfile.wallets}
                emergencyFundInitialBalance={accountProfile.emergencyFundInitialBalance ?? 0}
                manualEssentialMonthly={accountProfile.manualEssentialMonthly ?? 0}
                useManualEssentialMonthly={accountProfile.useManualEssentialMonthly ?? false}
                onSaveEmergencyFundSettings={requestSaveEmergencyFundSettings}
                onSaveTransaction={requestSaveTransaction}
                onImportTransactions={requestImportTransactions}
                onDeleteTransaction={requestDeleteTransaction}
                onInitAndSyncSheets={() => void handleInitAndSyncSheets()}
                onSaveDebt={requestSaveDebt}
                onImportDebts={requestImportDebts}
                onDeleteDebt={requestDeleteDebt}
                onRecordRepayment={requestRecordDebtRepayment}
              />
            )}

            {activeTab === 'goals' && (
              <GoalsView
                goals={goals}
                isLoading={isInitialDataLoad}
                onSaveGoal={requestSaveGoal}
                onImportGoals={requestImportGoals}
                onQuickIncrementGoal={requestQuickIncrementGoal}
                onDeleteGoal={requestDeleteGoal}
              />
            )}

            {activeTab === 'sync' && (
              <SyncSettingsView
                userEmail={user.email || ''}
                userName={accountProfile.displayName || user.displayName || ''}
                spreadsheetId={spreadsheetId}
                spreadsheetTitle={spreadsheetTitle}
                spreadsheetUrl={spreadsheetUrl}
                driveFiles={driveFiles}
                lastSyncedAt={lastSyncedAt}
                isSyncing={isSyncing}
                autoSyncEnabled={autoSyncEnabled}
                counts={{
                  transactions: transactions.length,
                  tasks: tasks.length,
                  goals: goals.length,
                  debts: debts.length,
                  debtRepayments: debtRepayments.length,
                }}
                googleCalendarCount={googleEvents.length}
                pendingCalendarSyncCount={calendarSyncPlan.totalOperations}
                calendarSyncEnabled={calendarSyncEnabled}
                isSyncingCalendar={isSyncingCalendar}
                calendarPermissionNeeded={calendarPermissionNeeded}
                onToggleCalendarSync={handleToggleCalendarSync}
                onSyncGoogleCalendar={() => void requestTwoWayCalendarSync()}
                onGrantCalendarPermission={() => void handleGrantCalendarPermission()}
                onToggleAutoSync={setAutoSyncEnabled}
                onSyncNow={async () => {
                  const activeToken = await ensureActiveToken();
                  if (!activeToken) return;
                  invalidateSpreadsheetMetaCache(spreadsheetId);
                  invalidateGoogleCalendarCache();
                  await loadFromSheet(activeToken, spreadsheetId, false, {
                    forceVerifyTabs: true,
                    includeCalendar: true,
                  });
                  showToast('Đã cấu hình đủ 6 tab chuẩn và đồng bộ Google Sheet.');
                  listAppSpreadsheets(activeToken)
                    .then((files) => setDriveFiles(files))
                    .catch(() => {});
                }}
                onConnectDifferentSheet={requestConnectExistingSheet}
                onCreateNewSheet={requestCreateNewSheet}
                onSignOut={handleSignOut}
              />
            )}

            {activeTab === 'account' && (
              <AccountView
                userEmail={user.email || ''}
                userName={user.displayName || ''}
                userPhotoUrl={user.photoURL}
                spreadsheetTitle={spreadsheetTitle}
                profile={accountProfile}
                isBusy={isMutating || isLoggingIn || isSyncing}
                onSaveProfile={requestSaveAccountProfile}
                onSwitchAccount={() => void handleSwitchAccount()}
                onRefreshSession={() => void handleRefreshSession()}
                onClearLocalSheetCache={handleClearLocalSheetCache}
                onSignOut={() => void handleSignOut()}
              />
            )}
          </Suspense>
        </div>
      </main>

      {/* Mobile Ultra-Slim Fixed Bottom Tab Bar (46px height) */}
      <nav
        aria-label="Thanh điều hướng di động"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-5 h-[46px]">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onTouchStart={() => preloadTabChunk(item.id)}
                onFocus={() => preloadTabChunk(item.id)}
                onClick={() => handleSelectTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  isActive ? 'text-blue-700' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <NsIcon name={item.icon} className="h-4 w-4" />
                <span className="text-[9.5px] font-semibold tracking-tight leading-none whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Subtle Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-slate-900 text-white px-3.5 py-2 text-xs font-semibold shadow-lg max-w-[92vw] truncate"
        >
          {toastMessage}
        </div>
      )}

      {/* Offline status indicator */}
      <OfflineIndicator />

      {/* Mandatory Explicit Confirmation Dialog for all Google Sheets mutations */}
      <ConfirmActionDialog
        dialog={confirmDialog}
        isBusy={isMutating}
        onClose={() => setConfirmDialog(null)}
        onExecute={executeConfirmedAction}
      />
    </div>
  );
}
