import { useState } from 'react';
import {
  ArrowLeftRight,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  Link2,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import type { DriveSpreadsheetItem } from '../types';
import {
  ACCOUNT_HEADERS,
  CALENDAR_HEADERS,
  FINANCE_HEADERS,
  GOALS_HEADERS,
  TAB_NAMES,
  extractSpreadsheetId,
} from '../utils/sheetsCodec';
import { PWAInstallButton } from './PWAInstallButton';

interface SyncSettingsViewProps {
  userEmail: string;
  userName: string;
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  driveFiles: DriveSpreadsheetItem[];
  lastSyncedAt: string | null;
  isSyncing: boolean;
  autoSyncEnabled: boolean;
  counts: { transactions: number; tasks: number; goals: number };
  onToggleAutoSync: (enabled: boolean) => void;
  onSyncNow: () => void;
  onConnectDifferentSheet: (newSpreadsheetId: string) => void;
  onCreateNewSheet: () => void;
  onSignOut: () => void;
}

export function SyncSettingsView({
  userEmail,
  userName,
  spreadsheetId,
  spreadsheetTitle,
  spreadsheetUrl,
  driveFiles,
  lastSyncedAt,
  isSyncing,
  autoSyncEnabled,
  counts,
  onToggleAutoSync,
  onSyncNow,
  onConnectDifferentSheet,
  onCreateNewSheet,
  onSignOut,
}: SyncSettingsViewProps) {
  const [newUrl, setNewUrl] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);

  const handleSwitchSheet = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedId = extractSpreadsheetId(newUrl);
    if (!parsedId) {
      setUrlError('Vui lòng dán đúng đường dẫn Google Sheet hoặc Spreadsheet ID hợp lệ.');
      return;
    }
    setUrlError(null);
    setNewUrl('');
    onConnectDifferentSheet(parsedId);
  };

  return (
    <div className="space-y-3 sm:space-y-6 max-w-4xl">
      {/* Connected Spreadsheet & Google Drive Card */}
      <section className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-6 space-y-3 sm:space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4">
          <div className="flex items-start gap-2.5 sm:gap-3.5 min-w-0">
            <div className="flex h-9 w-9 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-emerald-50 text-emerald-700">
              <FileSpreadsheet className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                {spreadsheetTitle}
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 sm:mt-1">
                Google Drive: <span className="text-slate-800 font-medium">{userEmail}</span>
                {lastSyncedAt && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="tabular-nums">Đồng bộ lúc {lastSyncedAt}</span>
                  </>
                )}
              </p>
              <p className="text-[10px] sm:text-[11px] font-mono text-slate-400 mt-0.5 truncate">
                ID: {spreadsheetId}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onSyncNow}
              disabled={isSyncing}
              className="min-h-[36px] sm:min-h-[44px] px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg sm:rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap disabled:opacity-60"
            >
              {isSyncing ? (
                <Loader2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              )}
              Đồng bộ ngay
            </button>

            <a
              href={spreadsheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] sm:min-h-[44px] px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              Mở Sheet
              <ExternalLink className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </a>

            <a
              href="https://drive.google.com/drive/my-drive"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] sm:min-h-[44px] px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FolderOpen className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-blue-700" />
              Google Drive
            </a>
          </div>
        </div>

        {/* Record counts */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 pt-2.5 sm:pt-4 border-t border-slate-100">
          <div>
            <p className="text-[11px] sm:text-xs text-slate-500">Tab {TAB_NAMES.FINANCE}</p>
            <p className="font-display text-base sm:text-xl font-bold text-slate-900 tabular-nums mt-0.5">
              {counts.transactions} dòng
            </p>
          </div>
          <div>
            <p className="text-[11px] sm:text-xs text-slate-500">Tab {TAB_NAMES.CALENDAR}</p>
            <p className="font-display text-base sm:text-xl font-bold text-slate-900 tabular-nums mt-0.5">
              {counts.tasks} dòng
            </p>
          </div>
          <div>
            <p className="text-[11px] sm:text-xs text-slate-500">Tab {TAB_NAMES.GOALS}</p>
            <p className="font-display text-base sm:text-xl font-bold text-slate-900 tabular-nums mt-0.5">
              {counts.goals} dòng
            </p>
          </div>
        </div>

        {/* Auto-sync toggle */}
        <div className="pt-2.5 sm:pt-4 border-t border-slate-100 flex items-center justify-between gap-3 sm:gap-4">
          <div>
            <p className="text-[13px] sm:text-sm font-semibold text-slate-900">
              Tự động cập nhật từ Google Sheet
            </p>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
              Tự động tải lại dữ liệu mới mỗi khi bạn quay lại ứng dụng hoặc sau mỗi 45 giây.
            </p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={autoSyncEnabled}
              onChange={(e) => onToggleAutoSync(e.target.checked)}
              aria-label="Bật tự động đồng bộ từ Google Sheet"
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-slate-200 rounded-full peer peer-checked:bg-blue-700 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-600/40 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-transform peer-checked:translate-x-5" />
          </label>
        </div>
      </section>

      {/* Run on Phone without App Store / CH Play Card */}
      <section className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-6 space-y-3 sm:space-y-4">
        <div className="flex items-start gap-2.5 sm:gap-3">
          <div className="flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-blue-50 text-blue-700">
            <Smartphone className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div>
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
              Dùng trên điện thoại không cần App Store / CH Play
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-600 mt-0.5 sm:mt-1 leading-relaxed">
              Mở trực tiếp bằng Chrome (Android) hoặc Safari (iPhone) và thêm ra màn hình chính để
              chạy toàn màn hình như ứng dụng thật, không cần cài từ kho ứng dụng.
            </p>
          </div>
        </div>
        <PWAInstallButton variant="card" />
      </section>

      {/* Direct Google Sheet Editing Guide */}
      <section className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-6 space-y-3 sm:space-y-4">
        <div className="flex items-start gap-2.5 sm:gap-3">
          <ArrowLeftRight className="h-4 w-4 sm:h-5 sm:w-5 text-blue-700 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
              Cách chỉnh sửa 2 chiều trực tiếp trên Google Sheets
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-600 mt-0.5 sm:mt-1 leading-relaxed">
              Bạn có thể mở Google Sheet trên máy tính hoặc ứng dụng Google Trang tính để thêm, sửa
              hoặc xóa dòng. Ứng dụng tự nhận diện cả dòng mới không có cột ID, ngày kiểu{' '}
              <span className="font-mono">DD/MM/YYYY</span> hoặc{' '}
              <span className="font-mono">YYYY-MM-DD</span>, và số tiền có dấu chấm/phẩy.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3 text-[11px] sm:text-xs">
          <div className="rounded-lg sm:rounded-xl bg-slate-50 border border-slate-200/80 p-2.5 sm:p-3.5">
            <p className="font-semibold text-slate-900">1. Tab {TAB_NAMES.FINANCE}</p>
            <p className="font-mono text-slate-600 mt-0.5 sm:mt-1 break-words">
              {FINANCE_HEADERS.join(' | ')}
            </p>
          </div>
          <div className="rounded-lg sm:rounded-xl bg-slate-50 border border-slate-200/80 p-2.5 sm:p-3.5">
            <p className="font-semibold text-slate-900">2. Tab {TAB_NAMES.CALENDAR}</p>
            <p className="font-mono text-slate-600 mt-0.5 sm:mt-1 break-words">
              {CALENDAR_HEADERS.join(' | ')}
            </p>
          </div>
          <div className="rounded-lg sm:rounded-xl bg-slate-50 border border-slate-200/80 p-2.5 sm:p-3.5">
            <p className="font-semibold text-slate-900">3. Tab {TAB_NAMES.GOALS}</p>
            <p className="font-mono text-slate-600 mt-0.5 sm:mt-1 break-words">
              {GOALS_HEADERS.join(' | ')}
            </p>
          </div>
          <div className="rounded-lg sm:rounded-xl bg-slate-50 border border-slate-200/80 p-2.5 sm:p-3.5">
            <p className="font-semibold text-slate-900">4. Tab {TAB_NAMES.ACCOUNT}</p>
            <p className="font-mono text-slate-600 mt-0.5 sm:mt-1 break-words">
              {ACCOUNT_HEADERS.join(' | ')}
            </p>
          </div>
        </div>
      </section>

      {/* Switch Sheet or Account */}
      <section className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-6 space-y-3 sm:space-y-4">
        <div className="flex items-center gap-2">
          <Link2 className="h-4 w-4 text-slate-600" />
          <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
            Đổi Google Sheet trong Google Drive
          </h3>
        </div>

        {driveFiles.length > 1 && (
          <div className="space-y-1.5 sm:space-y-2">
            <p className="text-[11px] sm:text-xs font-medium text-slate-600">
              Các bảng tính liên kết trong Google Drive của bạn:
            </p>
            <ul className="divide-y divide-slate-100 rounded-lg sm:rounded-xl border border-slate-200/80 px-3 sm:px-3.5">
              {driveFiles.map((file) => {
                const isCurrent = file.id === spreadsheetId;
                return (
                  <li key={file.id} className="py-2 sm:py-2.5 flex items-center justify-between gap-2.5 sm:gap-3">
                    <div className="min-w-0">
                      <p className="text-[13px] sm:text-sm font-medium text-slate-900 truncate">{file.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {isCurrent ? 'Đang kết nối' : 'Nhấn để chuyển sang bảng tính này'}
                      </p>
                    </div>
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => onConnectDifferentSheet(file.id)}
                        disabled={isSyncing}
                        className="min-h-[32px] sm:min-h-[36px] px-2.5 sm:px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0"
                      >
                        Chuyển
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <form onSubmit={handleSwitchSheet} className="flex flex-col sm:flex-row gap-2 sm:gap-2.5">
          <input
            type="text"
            value={newUrl}
            onChange={(e) => {
              setNewUrl(e.target.value);
              if (urlError) setUrlError(null);
            }}
            placeholder="Dán link Google Sheet khác hoặc Spreadsheet ID..."
            aria-label="Đường dẫn Google Sheet mới"
            className="flex-1 min-h-[38px] sm:min-h-[44px] rounded-lg sm:rounded-xl border border-slate-300 bg-white px-3 sm:px-3.5 text-[13px] sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
          <button
            type="submit"
            disabled={isSyncing}
            className="min-h-[38px] sm:min-h-[44px] px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-lg sm:rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 whitespace-nowrap"
          >
            Chuyển sang Sheet này
          </button>
        </form>
        {urlError && <p className="text-xs text-rose-600">{urlError}</p>}

        <div className="pt-2.5 sm:pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onCreateNewSheet}
            disabled={isSyncing}
            className="min-h-[36px] sm:min-h-[42px] px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl text-xs font-semibold text-blue-700 hover:bg-blue-50 inline-flex items-center gap-1.5"
          >
            <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            Tạo bảng tính Google Sheet mới
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[36px] sm:min-h-[42px] px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg sm:rounded-xl border border-slate-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors"
          >
            <LogOut className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            Đăng xuất ({userName || userEmail})
          </button>
        </div>
      </section>
    </div>
  );
}

