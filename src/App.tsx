import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeftRight,
  CalendarDays,
  ExternalLink,
  FolderOpen,
  Loader2,
  RefreshCw,
  Target,
  UserCircle2,
  Wallet,
} from 'lucide-react';
import type {
  AccountProfile,
  ActiveTab,
  CalendarTask,
  ConfirmDialogState,
  DriveSpreadsheetItem,
  PersonalGoal,
  SheetIdsMap,
  Transaction,
} from './types';
import {
  clearCachedToken,
  googleSignIn,
  googleSignInRedirect,
  initAuth,
  logout,
} from './services/googleAuth';
import {
  AuthExpiredError,
  DEFAULT_SPREADSHEET_TITLE,
  appendGoalToSheet,
  appendTaskToSheet,
  appendTransactionToSheet,
  createAppSpreadsheet,
  deleteSheetRow,
  ensureSpreadsheetTabs,
  fetchWorkspaceData,
  findAppSpreadsheet,
  listAppSpreadsheets,
  saveAccountProfileToSheet,
  updateGoalInSheet,
  updateTaskInSheet,
  updateTransactionInSheet,
} from './services/sheetsApi';
import { formatVnd } from './utils/domainMath';
import { formatGoogleAuthError } from './utils/authErrors';
import { DEFAULT_ACCOUNT_PROFILE, TAB_NAMES } from './utils/sheetsCodec';
import { SignedOutLanding } from './components/SignedOutLanding';
import { SheetSetupScreen } from './components/SheetSetupScreen';
import { FinanceView } from './components/FinanceView';
import { CalendarView } from './components/CalendarView';
import { GoalsView } from './components/GoalsView';
import { SyncSettingsView } from './components/SyncSettingsView';
import { AccountView } from './components/AccountView';
import { ConfirmActionDialog } from './components/ConfirmActionDialog';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';

const SHEET_ID_STORAGE_PREFIX = 'nhipsong_sheet_id_';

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

  // Live Google Sheets data
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [tasks, setTasks] = useState<CalendarTask[]>([]);
  const [goals, setGoals] = useState<PersonalGoal[]>([]);
  const [accountProfile, setAccountProfile] = useState<AccountProfile>(DEFAULT_ACCOUNT_PROFILE);
  const hasAppliedDefaultTabRef = useRef(false);

  // UI & Sync state
  const [activeTab, setActiveTab] = useState<ActiveTab>('calendar');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isInitialDataLoad, setIsInitialDataLoad] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Mandatory explicit confirmation dialog state
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [isMutating, setIsMutating] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const handleAuthError = useCallback((err: unknown): boolean => {
    if (err instanceof AuthExpiredError) {
      clearCachedToken();
      setToken(null);
      setNeedsAuth(true);
      setAuthNotice(err.message);
      return true;
    }
    return false;
  }, []);

  // Subscribe to Firebase auth state
  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      (redirectError) => {
        setUser(null);
        setToken(null);
        setHasDiscoveredSheet(false);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
        if (redirectError) {
          setAuthNotice(formatGoogleAuthError(redirectError));
        }
      }
    );
    return unsubscribe;
  }, []);

  // Load workspace data from a connected Google Sheet
  const loadFromSheet = useCallback(
    async (activeToken: string, targetSheetId: string, showSpinner = false) => {
      if (showSpinner) setIsInitialDataLoad(true);
      setIsSyncing(true);
      setSyncError(null);
      try {
        const data = await fetchWorkspaceData(activeToken, targetSheetId);
        setTransactions(data.transactions);
        setTasks(data.tasks);
        setGoals(data.goals);
        setAccountProfile(data.accountProfile);
        if (!hasAppliedDefaultTabRef.current) {
          hasAppliedDefaultTabRef.current = true;
          setActiveTab(data.accountProfile.defaultTab);
        }
        setSheetIds(data.sheetIds);
        setSpreadsheetTitle(data.spreadsheetTitle);
        setSpreadsheetUrl(data.spreadsheetUrl);
        setLastSyncedAt(formatTimeNow());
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
    },
    [handleAuthError]
  );

  // Auto-discover user's spreadsheet after sign-in
  const discoverOrConnectSheet = useCallback(
    async (activeToken: string, activeUser: User) => {
      setIsDiscoveringSheet(true);
      setSyncError(null);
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
            await loadFromSheet(activeToken, info.spreadsheetId, true);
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
            await loadFromSheet(activeToken, existing.spreadsheetId, true);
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

  // 2-way automatic pull when returning from Google Sheets app or periodically
  useEffect(() => {
    if (!autoSyncEnabled || needsAuth || !token || !spreadsheetId) return;

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && !isMutating) {
        void loadFromSheet(token, spreadsheetId, false);
      }
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !isMutating) {
        void loadFromSheet(token, spreadsheetId, false);
      }
    }, 45_000);

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [autoSyncEnabled, needsAuth, token, spreadsheetId, isMutating, loadFromSheet]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      if (result) {
        hasAppliedDefaultTabRef.current = false;
        setHasDiscoveredSheet(false);
        setUser(result.user);
        setToken(result.accessToken);
        setNeedsAuth(false);
        setSpreadsheetId(null);
      }
    } catch (err) {
      console.error('Login failed:', err);
      setAuthNotice(formatGoogleAuthError(err));
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLoginRedirect = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      await googleSignInRedirect();
    } catch (err) {
      console.error('Redirect login failed:', err);
      setAuthNotice(formatGoogleAuthError(err));
      setIsLoggingIn(false);
    }
  };

  const handleSwitchAccount = async () => {
    setIsLoggingIn(true);
    setSyncError(null);
    try {
      const result = await googleSignIn();
      if (result) {
        hasAppliedDefaultTabRef.current = false;
        setHasDiscoveredSheet(false);
        setUser(result.user);
        setToken(result.accessToken);
        setNeedsAuth(false);
        setSpreadsheetId(null);
        setTransactions([]);
        setTasks([]);
        setGoals([]);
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
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setToken(result.accessToken);
        setNeedsAuth(false);
        if (result.user.email === prevEmail && spreadsheetId) {
          await loadFromSheet(result.accessToken, spreadsheetId, false);
          showToast('Đã làm mới phiên đăng nhập và đồng bộ dữ liệu.');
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

  const handleClearLocalSheetCache = () => {
    clearSavedSheetId(user?.email);
    hasAppliedDefaultTabRef.current = false;
    setHasDiscoveredSheet(true);
    setSpreadsheetId(null);
    setTransactions([]);
    setTasks([]);
    setGoals([]);
    setAccountProfile(DEFAULT_ACCOUNT_PROFILE);
    showToast('Đã gỡ liên kết lưu trên trình duyệt. Hãy chọn hoặc tạo Sheet mới.');
  };

  const handleSignOut = async () => {
    await logout();
    hasAppliedDefaultTabRef.current = false;
    setHasDiscoveredSheet(false);
    setUser(null);
    setToken(null);
    setSpreadsheetId(null);
    setTransactions([]);
    setTasks([]);
    setGoals([]);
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
    if (!token || !user) return;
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
        const created = await createAppSpreadsheet(token);
        saveSheetId(user.email, created.spreadsheetId);
        setSpreadsheetId(created.spreadsheetId);
        setSpreadsheetTitle(created.title);
        setSpreadsheetUrl(created.spreadsheetUrl);
        setSheetIds(created.sheetIds);
        await loadFromSheet(token, created.spreadsheetId, true);
        showToast('Đã tạo và kết nối Google Sheet mới.');
      },
    });
  };

  const requestConnectExistingSheet = (targetId: string) => {
    if (!token || !user) return;
    setConfirmDialog({
      title: 'Kết nối với Google Sheet đã chọn?',
      description:
        'Ứng dụng sẽ kiểm tra bảng tính này và tự động bổ sung các tab ThuChi, CongViec, MucTieu, TaiKhoan nếu chưa có (không xóa dữ liệu hiện có).',
      confirmLabel: 'Xác nhận kết nối',
      details: [`Spreadsheet ID: ${targetId}`],
      onConfirm: async () => {
        const info = await ensureSpreadsheetTabs(token, targetId);
        saveSheetId(user.email, info.spreadsheetId);
        setSpreadsheetId(info.spreadsheetId);
        setSpreadsheetTitle(info.title);
        setSpreadsheetUrl(info.spreadsheetUrl);
        setSheetIds(info.sheetIds);
        await loadFromSheet(token, info.spreadsheetId, true);
        showToast('Đã kết nối và đồng bộ Google Sheet.');
      },
    });
  };

  // --- Confirmed Finance Mutations ---
  const requestSaveTransaction = (
    tx: Omit<Transaction, 'rowIndex'>,
    existing?: Transaction
  ) => {
    if (!token || !spreadsheetId) return;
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
        if (existing) {
          await updateTransactionInSheet(token, spreadsheetId, {
            ...tx,
            rowIndex: existing.rowIndex,
          });
        } else {
          await appendTransactionToSheet(token, spreadsheetId, tx);
        }
        await loadFromSheet(token, spreadsheetId, false);
        showToast(existing ? 'Đã cập nhật giao dịch lên Google Sheet.' : 'Đã thêm giao dịch vào Google Sheet.');
      },
    });
  };

  const requestDeleteTransaction = (tx: Transaction) => {
    if (!token || !spreadsheetId) return;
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
        await deleteSheetRow(token, spreadsheetId, sheetId, tx.rowIndex);
        await loadFromSheet(token, spreadsheetId, false);
        showToast('Đã xóa giao dịch khỏi Google Sheet.');
      },
    });
  };

  // --- Confirmed Calendar Task Mutations ---
  const requestSaveTask = (
    task: Omit<CalendarTask, 'rowIndex'>,
    existing?: CalendarTask
  ) => {
    if (!token || !spreadsheetId) return;
    setConfirmDialog({
      title: existing ? 'Cập nhật công việc trên Google Sheet?' : 'Thêm công việc vào Google Sheet?',
      description: existing
        ? `Cập nhật dòng ${existing.rowIndex} trong tab ${TAB_NAMES.CALENDAR} của bảng tính "${spreadsheetTitle}".`
        : `Thêm công việc mới vào tab ${TAB_NAMES.CALENDAR} của bảng tính "${spreadsheetTitle}".`,
      confirmLabel: existing ? 'Xác nhận cập nhật' : 'Xác nhận lưu',
      details: [
        `Công việc: ${task.title}`,
        `Thời gian: ${task.date} · ${
          task.allDay ? 'Cả ngày' : `${task.startTime} – ${task.endTime}`
        }`,
      ],
      onConfirm: async () => {
        if (existing) {
          await updateTaskInSheet(token, spreadsheetId, {
            ...task,
            rowIndex: existing.rowIndex,
          });
        } else {
          await appendTaskToSheet(token, spreadsheetId, task);
        }
        await loadFromSheet(token, spreadsheetId, false);
        showToast(existing ? 'Đã cập nhật lịch việc lên Google Sheet.' : 'Đã lưu công việc vào Google Sheet.');
      },
    });
  };

  const requestToggleTaskComplete = (task: CalendarTask) => {
    if (!token || !spreadsheetId) return;
    const nextDone = !task.completed;
    setConfirmDialog({
      title: nextDone ? 'Đánh dấu hoàn thành công việc?' : 'Mở lại công việc này?',
      description: `Cập nhật trạng thái hoàn thành cho dòng ${task.rowIndex} trong tab ${TAB_NAMES.CALENDAR} trên Google Sheet.`,
      confirmLabel: 'Xác nhận cập nhật',
      details: [
        `Công việc: ${task.title}`,
        `Trạng thái mới: ${nextDone ? 'Đã hoàn thành' : 'Chưa hoàn thành'}`,
      ],
      onConfirm: async () => {
        await updateTaskInSheet(token, spreadsheetId, {
          ...task,
          completed: nextDone,
          updatedAt: new Date().toISOString(),
        });
        await loadFromSheet(token, spreadsheetId, false);
        showToast(nextDone ? 'Đã đánh dấu hoàn thành trên Sheet.' : 'Đã mở lại công việc trên Sheet.');
      },
    });
  };

  const requestDeleteTask = (task: CalendarTask) => {
    if (!token || !spreadsheetId) return;
    const sheetId = sheetIds.CongViec;
    if (typeof sheetId !== 'number') {
      setSyncError('Không tìm thấy mã trang tính CongViec. Vui lòng nhấn Đồng bộ lại.');
      return;
    }

    setConfirmDialog({
      title: 'Xóa công việc khỏi Google Sheet?',
      description: `Thao tác này sẽ xóa vĩnh viễn dòng ${task.rowIndex} trong tab ${TAB_NAMES.CALENDAR} và không thể hoàn tác.`,
      confirmLabel: 'Xóa khỏi Sheet',
      variant: 'danger',
      details: [
        `Công việc: ${task.title}`,
        `Ngày: ${task.date}${task.allDay ? ' · Cả ngày' : ` · ${task.startTime} – ${task.endTime}`}`,
      ],
      onConfirm: async () => {
        await deleteSheetRow(token, spreadsheetId, sheetId, task.rowIndex);
        await loadFromSheet(token, spreadsheetId, false);
        showToast('Đã xóa công việc khỏi Google Sheet.');
      },
    });
  };

  // --- Confirmed Goal Mutations ---
  const requestSaveGoal = (
    goal: Omit<PersonalGoal, 'rowIndex'>,
    existing?: PersonalGoal
  ) => {
    if (!token || !spreadsheetId) return;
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
        if (existing) {
          await updateGoalInSheet(token, spreadsheetId, {
            ...goal,
            rowIndex: existing.rowIndex,
          });
        } else {
          await appendGoalToSheet(token, spreadsheetId, goal);
        }
        await loadFromSheet(token, spreadsheetId, false);
        showToast(existing ? 'Đã cập nhật mục tiêu lên Google Sheet.' : 'Đã thêm mục tiêu vào Google Sheet.');
      },
    });
  };

  const requestQuickIncrementGoal = (goal: PersonalGoal, delta: number) => {
    if (!token || !spreadsheetId) return;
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
        await updateGoalInSheet(token, spreadsheetId, {
          ...goal,
          currentValue: nextValue,
          status: nextStatus,
          updatedAt: new Date().toISOString(),
        });
        await loadFromSheet(token, spreadsheetId, false);
        showToast('Đã cập nhật tiến độ mục tiêu lên Google Sheet.');
      },
    });
  };

  const requestDeleteGoal = (goal: PersonalGoal) => {
    if (!token || !spreadsheetId) return;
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
        await deleteSheetRow(token, spreadsheetId, sheetId, goal.rowIndex);
        await loadFromSheet(token, spreadsheetId, false);
        showToast('Đã xóa mục tiêu khỏi Google Sheet.');
      },
    });
  };

  // --- Confirmed Account Profile Mutations ---
  const requestSaveAccountProfile = (nextProfile: AccountProfile) => {
    if (!token || !spreadsheetId) return;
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
        await saveAccountProfileToSheet(token, spreadsheetId, nextProfile);
        await loadFromSheet(token, spreadsheetId, false);
        showToast('Đã lưu cấu hình tài khoản lên Google Sheet.');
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

  if (needsAuth || !user || !token) {
    return (
      <>
        <SignedOutLanding
          onSignIn={handleLogin}
          onSignInRedirect={handleLoginRedirect}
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
    icon: typeof Wallet;
  }> = [
    { id: 'calendar', label: 'Lịch việc', pageTitle: 'Lịch công việc', icon: CalendarDays },
    { id: 'finance', label: 'Thu chi', pageTitle: 'Thu chi cá nhân', icon: Wallet },
    { id: 'goals', label: 'Mục tiêu', pageTitle: 'Mục tiêu cá nhân', icon: Target },
    { id: 'sync', label: 'Đồng bộ', pageTitle: 'Đồng bộ Google Sheets', icon: ArrowLeftRight },
    { id: 'account', label: 'Tài khoản', pageTitle: 'Quản lý tài khoản', icon: UserCircle2 },
  ];

  const activeNav = navItems.find((item) => item.id === activeTab) ?? navItems[0];

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Left Navigation Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-100">
          <img
            src={`${import.meta.env.BASE_URL}assets/aistudio/navbar-logo-2x_11117baa.png`}
            alt="PLH-Marty"
            referrerPolicy="no-referrer"
            className="h-10 w-auto object-contain shrink-0"
          />
          <span className="font-display text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap">
            PLH-Marty
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-1.5" aria-label="Điều hướng chính">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-3 transition-colors ${
                  isActive
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span className="whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 space-y-2.5">
          <button
            type="button"
            onClick={() => void loadFromSheet(token, spreadsheetId, false)}
            disabled={isSyncing}
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin text-blue-700' : ''}`} />
            {isSyncing ? 'Đang đồng bộ...' : 'Đồng bộ 2 chiều'}
          </button>

          {spreadsheetUrl && (
            <div className="grid grid-cols-2 gap-1.5">
              <a
                href={spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
              >
                Mở Sheet
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <a
                href="https://drive.google.com/drive/my-drive"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
              >
                <FolderOpen className="h-3.5 w-3.5 text-blue-700" />
                Drive
              </a>
            </div>
          )}

          <PWAInstallButton variant="card" />

          <p className="text-[11px] text-slate-400 text-center truncate px-1">
            {accountProfile.displayName || user.displayName || user.email}
            {lastSyncedAt ? ` · ${lastSyncedAt}` : ''}
          </p>
        </div>
      </aside>

      {/* Mobile Compact Sticky Top Bar (52px height — total sticky with bottom nav <= 13.5% of mobile viewport) */}
      <header className="lg:hidden sticky top-0 z-30 h-[52px] bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <img
            src={`${import.meta.env.BASE_URL}assets/aistudio/navbar-logo-2x_11117baa.png`}
            alt="PLH-Marty"
            referrerPolicy="no-referrer"
            className="h-8 w-auto object-contain shrink-0"
          />
          <h1 className="font-display text-base font-extrabold text-slate-900 truncate">
            {activeNav.pageTitle}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void loadFromSheet(token, spreadsheetId, false)}
          disabled={isSyncing}
          aria-label="Đồng bộ dữ liệu 2 chiều với Google Sheets"
          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin text-blue-700' : ''}`} />
          Đồng bộ
        </button>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-64 pb-20 lg:pb-10">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-5">
          {/* Desktop Page Heading */}
          <div className="hidden lg:flex items-baseline justify-between gap-4 border-b border-slate-200/80 pb-4">
            <div>
              <h1 className="font-display text-2xl font-extrabold text-slate-900">
                {activeNav.pageTitle}
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                {spreadsheetTitle}
                {lastSyncedAt && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="tabular-nums">Cập nhật lúc {lastSyncedAt}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          {syncError && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 flex items-center justify-between gap-3 text-sm text-rose-800"
            >
              <span>{syncError}</span>
              <button
                type="button"
                onClick={() => void loadFromSheet(token, spreadsheetId, false)}
                className="min-h-[36px] px-3 py-1 rounded-lg bg-white border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-100 whitespace-nowrap shrink-0"
              >
                Thử lại
              </button>
            </div>
          )}

          {activeTab === 'calendar' && (
            <CalendarView
              tasks={tasks}
              isLoading={isInitialDataLoad}
              defaultViewMode={accountProfile.defaultCalendarView}
              onSaveTask={requestSaveTask}
              onToggleTaskComplete={requestToggleTaskComplete}
              onDeleteTask={requestDeleteTask}
            />
          )}

          {activeTab === 'finance' && (
            <FinanceView
              transactions={transactions}
              isLoading={isInitialDataLoad}
              monthlyBudget={accountProfile.monthlyBudget}
              wallets={accountProfile.wallets}
              onSaveTransaction={requestSaveTransaction}
              onDeleteTransaction={requestDeleteTransaction}
            />
          )}

          {activeTab === 'goals' && (
            <GoalsView
              goals={goals}
              isLoading={isInitialDataLoad}
              onSaveGoal={requestSaveGoal}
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
              }}
              onToggleAutoSync={setAutoSyncEnabled}
              onSyncNow={() => {
                void loadFromSheet(token, spreadsheetId, false);
                listAppSpreadsheets(token)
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
        </div>
      </main>

      {/* Mobile Fixed Bottom Tab Bar (60px height — thumb reach zone) */}
      <nav
        aria-label="Thanh điều hướng di động"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-5 h-[60px]">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 transition-colors ${
                  isActive ? 'text-blue-700' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={isActive ? 2.4 : 1.9} />
                <span className="text-[11px] font-semibold tracking-tight leading-none whitespace-nowrap">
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
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-slate-900 text-white px-4 py-2.5 text-xs font-semibold shadow-lg whitespace-nowrap"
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
