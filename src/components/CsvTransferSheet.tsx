import { useEffect, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { BottomSheet } from './BottomSheet';

export interface CsvPreviewRow {
  primary: string;
  secondary?: string;
  badge?: string;
}

export interface CsvParsedSummary<T> {
  items: T[];
  skippedCount: number;
  summaryText?: string;
  previewRows: CsvPreviewRow[];
  emptyErrorMessage?: string;
}

interface CsvTransferSheetProps<T> {
  open: boolean;
  initialTab?: 'import' | 'export';
  title: string;
  subtitle: string;
  itemLabel: string;
  sheetTabName: string;
  requiredColumnsHint: string;
  exportCount: number;
  exportFilename: string;
  templateFilename: string;
  buildExportCsv: () => string;
  buildTemplateCsv: () => string;
  parseCsvText: (rawText: string) => CsvParsedSummary<T>;
  onConfirmImport: (items: T[]) => void;
  onClose: () => void;
}

function triggerCsvDownload(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function CsvTransferSheet<T>({
  open,
  initialTab = 'import',
  title,
  subtitle,
  itemLabel,
  sheetTabName,
  requiredColumnsHint,
  exportCount,
  exportFilename,
  templateFilename,
  buildExportCsv,
  buildTemplateCsv,
  parseCsvText,
  onConfirmImport,
  onClose,
}: CsvTransferSheetProps<T>) {
  const [activeTab, setActiveTab] = useState<'import' | 'export'>(initialTab);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filename, setFilename] = useState<string | null>(null);
  const [parsed, setParsed] = useState<CsvParsedSummary<T> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setNotice(null);
      setError(null);
    }
  }, [open, initialTab]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setNotice(null);
    setError(null);
    try {
      const text = await file.text();
      const result = parseCsvText(text);
      setFilename(file.name);
      setParsed(result);
      if (result.items.length === 0) {
        setError(
          result.emptyErrorMessage ??
            `Không tìm thấy dòng ${itemLabel} hợp lệ. Hãy kiểm tra tên cột (${requiredColumnsHint}) hoặc tải file mẫu CSV.`
        );
      }
    } catch {
      setParsed(null);
      setError('Không thể đọc file vừa chọn. Vui lòng thử lại với định dạng .csv.');
    }
  };

  const handleConfirm = () => {
    if (!parsed || parsed.items.length === 0) return;
    const toImport = parsed.items;
    setParsed(null);
    setFilename(null);
    onClose();
    onConfirmImport(toImport);
  };

  const handleExport = () => {
    if (exportCount === 0) {
      setNotice(`Chưa có ${itemLabel} nào để tải xuống.`);
      return;
    }
    triggerCsvDownload(buildExportCsv(), exportFilename);
    setNotice(`Đã tải xuống ${exportCount} ${itemLabel} (${exportFilename}).`);
  };

  const handleDownloadTemplate = () => {
    triggerCsvDownload(buildTemplateCsv(), templateFilename);
    setNotice(`Đã tải file mẫu ${templateFilename}.`);
  };

  return (
    <BottomSheet open={open} title={title} subtitle={subtitle} onClose={onClose}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setActiveTab('import');
              setNotice(null);
            }}
            className={`min-h-[38px] rounded-lg text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 ${
              activeTab === 'import'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            Tải dữ liệu lên (CSV)
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('export');
              setNotice(null);
            }}
            className={`min-h-[38px] rounded-lg text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 ${
              activeTab === 'export'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            Tải xuống ({exportCount})
          </button>
        </div>

        {activeTab === 'import' ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 text-center space-y-2.5">
              <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <Upload className="h-4 w-4" />
              </div>
              <div className="space-y-1">
                <p className="text-xs sm:text-sm font-bold text-slate-900">
                  Chọn file CSV để tải {itemLabel} lên tab {sheetTabName}
                </p>
                <p className="text-[11px] text-slate-500">
                  Hỗ trợ file Excel/CSV chuẩn tiếng Việt (phân tách dấu phẩy hoặc chấm phẩy). Cột cần có:{' '}
                  <span className="font-medium text-slate-700">{requiredColumnsHint}</span>.
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => void handleFileChange(e)}
                className="sr-only"
                aria-label={`Chọn file CSV chứa danh sách ${itemLabel}`}
              />

              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Chọn file .csv từ máy
                </button>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                  Tải file mẫu CSV
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700"
              >
                {error}
              </div>
            )}

            {parsed && parsed.items.length > 0 && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3 space-y-2.5">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-900 truncate">
                    {filename || 'File đã chọn'}
                  </span>
                  <span className="font-bold text-blue-700 tabular-nums whitespace-nowrap">
                    {parsed.items.length} dòng hợp lệ
                    {parsed.skippedCount > 0 ? ` · bỏ qua ${parsed.skippedCount}` : ''}
                  </span>
                </div>

                {parsed.summaryText && (
                  <p className="text-[11px] font-medium text-slate-700 tabular-nums">
                    {parsed.summaryText}
                  </p>
                )}

                {parsed.previewRows.length > 0 && (
                  <ul className="divide-y divide-slate-200/70 rounded-lg bg-white border border-slate-200/80 overflow-hidden text-[11px]">
                    {parsed.previewRows.slice(0, 4).map((row, idx) => (
                      <li
                        key={idx}
                        className="px-2.5 py-1.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{row.primary}</p>
                          {row.secondary && (
                            <p className="text-[10px] text-slate-500 truncate">{row.secondary}</p>
                          )}
                        </div>
                        {row.badge && (
                          <span className="text-[10.5px] font-bold text-slate-700 tabular-nums whitespace-nowrap shrink-0">
                            {row.badge}
                          </span>
                        )}
                      </li>
                    ))}
                    {parsed.items.length > 4 && (
                      <li className="px-2.5 py-1 text-center text-[10px] text-slate-500 bg-slate-50">
                        ... và {parsed.items.length - 4} dòng nữa
                      </li>
                    )}
                  </ul>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setParsed(null);
                      setFilename(null);
                      setError(null);
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Chọn lại
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirm}
                    className="min-h-[38px] px-4 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold transition-colors"
                  >
                    Tải lên {parsed.items.length} {itemLabel} vào Sheet
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-600">
                Toàn bộ dữ liệu từ tab <strong className="font-mono text-slate-900">{sheetTabName}</strong>
              </span>
              <span className="font-bold text-slate-900 tabular-nums">
                {exportCount} {itemLabel}
              </span>
            </div>

            <button
              type="button"
              onClick={handleExport}
              disabled={exportCount === 0}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Tải Excel / CSV (.csv)
            </button>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              File CSV dùng mã hóa UTF-8 BOM, mở trực tiếp bằng Microsoft Excel hoặc Google Sheets không bị lỗi font tiếng Việt.
            </p>
          </div>
        )}

        {notice && (
          <p className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-medium text-emerald-800">
            {notice}
          </p>
        )}
      </div>
    </BottomSheet>
  );
}
