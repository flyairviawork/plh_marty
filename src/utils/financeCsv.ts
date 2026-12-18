import type { Transaction } from '../types';
import {
  createItemId,
  normalizeSheetDate,
  parseSheetNumber,
  parseTransactionType,
} from './sheetsCodec';

export const EXPORT_CSV_HEADERS = [
  'Ngày',
  'Loại',
  'Danh mục',
  'Số tiền (VNĐ)',
  'Ghi chú',
  'Phương thức',
  'ID',
  'Cập nhật lúc',
] as const;

/**
 * Escapes a single CSV cell according to RFC 4180.
 * Optionally neutralizes spreadsheet formula injection on untrusted text cells.
 */
function escapeCsvCell(value: string | number, isText = true): string {
  let str = String(value ?? '');
  if (isText && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serializes transactions to a UTF-8 BOM CSV string ready for Microsoft Excel and Google Sheets.
 */
export function buildTransactionsCsv(transactions: Transaction[]): string {
  const sorted = [...transactions].sort(
    (a, b) => b.date.localeCompare(a.date) || b.rowIndex - a.rowIndex
  );

  const lines: string[] = [
    EXPORT_CSV_HEADERS.map((h) => escapeCsvCell(h, false)).join(','),
  ];

  for (const tx of sorted) {
    const row = [
      escapeCsvCell(tx.date, false),
      escapeCsvCell(tx.type === 'income' ? 'Thu' : 'Chi', false),
      escapeCsvCell(tx.category, true),
      escapeCsvCell(Math.round(tx.amount), false),
      escapeCsvCell(tx.note, true),
      escapeCsvCell(tx.paymentMethod, true),
      escapeCsvCell(tx.id, false),
      escapeCsvCell(tx.updatedAt, false),
    ];
    lines.push(row.join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

/**
 * Builds a structured JSON backup payload for transactions.
 */
export function buildTransactionsJson(
  transactions: Transaction[],
  meta: { scope: string; exportedAt?: string }
): string {
  const sorted = [...transactions].sort(
    (a, b) => b.date.localeCompare(a.date) || b.rowIndex - a.rowIndex
  );
  let totalIncome = 0;
  let totalExpense = 0;
  for (const tx of sorted) {
    if (tx.type === 'income') totalIncome += tx.amount;
    else totalExpense += tx.amount;
  }

  return JSON.stringify(
    {
      exportedAt: meta.exportedAt ?? new Date().toISOString(),
      scope: meta.scope,
      count: sorted.length,
      summary: {
        totalIncome,
        totalExpense,
        netBalance: totalIncome - totalExpense,
      },
      transactions: sorted.map(({ rowIndex: _rowIndex, ...rest }) => rest),
    },
    null,
    2
  );
}

/**
 * Generates a ready-to-fill UTF-8 BOM CSV template with example Vietnamese rows.
 */
export function buildTransactionsTemplateCsv(todayIso: string): string {
  const sampleRows: Array<Array<string | number>> = [
    [todayIso, 'Thu', 'Lương', 20000000, 'Lương tháng này', 'Chuyển khoản'],
    [todayIso, 'Chi', 'Ăn uống', 85000, 'Cơm trưa văn phòng', 'Tiền mặt'],
    [todayIso, 'Chi', 'Trích quỹ dự phòng', 3000000, 'Gửi tiết kiệm dự phòng', 'Chuyển khoản'],
  ];

  const headerLine = EXPORT_CSV_HEADERS.slice(0, 6).join(',');
  const dataLines = sampleRows.map((row) =>
    row.map((cell, idx) => escapeCsvCell(cell, idx !== 3)).join(',')
  );

  return `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
}

export function buildExportFilename(
  scope: 'month' | 'filtered' | 'year' | 'all',
  monthKey: string,
  todayIso: string,
  ext: 'csv' | 'json',
  year?: number
): string {
  if (scope === 'month') {
    return `thu-chi-${monthKey}.${ext}`;
  }
  if (scope === 'filtered') {
    return `thu-chi-loc-${monthKey}.${ext}`;
  }
  if (scope === 'year') {
    const targetYear = year ?? Number(monthKey.slice(0, 4));
    return `thu-chi-nam-${targetYear}.${ext}`;
  }
  return `thu-chi-tat-ca-${todayIso}.${ext}`;
}

function stripDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Parses RFC-4180 CSV text supporting comma or semicolon delimiters and quoted values.
 */
function parseCsvMatrix(rawText: string): string[][] {
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const firstLine = cleaned.split(/\r?\n/, 1)[0] ?? '';
  const commaCount = (firstLine.match(/,/g) ?? []).length;
  const semiCount = (firstLine.match(/;/g) ?? []).length;
  const delimiter = semiCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell);
      currentCell = '';
    } else if (ch === '\r') {
      if (cleaned[i + 1] === '\n') i += 1;
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else if (ch === '\n') {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export interface ParsedCsvImportResult {
  transactions: Array<Omit<Transaction, 'rowIndex'>>;
  skippedCount: number;
  totalIncome: number;
  totalExpense: number;
}

/**
 * Parses an uploaded CSV (exported by this app, Google Sheets, or Excel) into valid Transaction drafts.
 */
export function parseTransactionsCsv(
  rawText: string,
  fallbackDate: string,
  defaultWallet = 'Chuyển khoản'
): ParsedCsvImportResult {
  const matrix = parseCsvMatrix(rawText);
  if (matrix.length <= 1) {
    return { transactions: [], skippedCount: 0, totalIncome: 0, totalExpense: 0 };
  }

  const headerNorms = matrix[0].map(stripDiacritics);
  const findCol = (aliases: string[]): number =>
    headerNorms.findIndex((h) => aliases.some((a) => h === a || h.includes(a)));

  const dateCol = findCol(['ngay', 'date']);
  const typeCol = findCol(['loai', 'type']);
  const categoryCol = findCol(['danhmuc', 'category', 'hangmuc']);
  const amountCol = findCol(['sotien', 'amount', 'tien', 'giatri']);
  const noteCol = findCol(['ghichu', 'note', 'mota', 'diengiai']);
  const methodCol = findCol(['phuongthuc', 'vi', 'method', 'payment', 'nguontien']);

  if (amountCol === -1) {
    return {
      transactions: [],
      skippedCount: matrix.length - 1,
      totalIncome: 0,
      totalExpense: 0,
    };
  }

  const nowIso = new Date().toISOString();
  const transactions: Array<Omit<Transaction, 'rowIndex'>> = [];
  let skippedCount = 0;
  let totalIncome = 0;
  let totalExpense = 0;

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    const rawAmount = parseSheetNumber(row[amountCol]);
    const amount = Math.round(Math.abs(rawAmount));
    if (!Number.isFinite(amount) || amount <= 0) {
      skippedCount += 1;
      continue;
    }

    const type =
      typeCol >= 0
        ? parseTransactionType(row[typeCol])
        : rawAmount > 0 && String(row[amountCol] ?? '').trim().startsWith('+')
        ? 'income'
        : 'expense';

    const date =
      dateCol >= 0 ? normalizeSheetDate(row[dateCol], fallbackDate) : fallbackDate;

    const rawCategory = categoryCol >= 0 ? String(row[categoryCol] ?? '').trim() : '';
    const category =
      rawCategory.replace(/^'/, '') || (type === 'income' ? 'Thu nhập khác' : 'Chi khác');

    const note =
      noteCol >= 0 ? String(row[noteCol] ?? '').trim().replace(/^'/, '') : '';

    const paymentMethod =
      methodCol >= 0
        ? String(row[methodCol] ?? '').trim().replace(/^'/, '') || defaultWallet
        : defaultWallet;

    transactions.push({
      id: createItemId('tc'),
      date,
      type,
      category,
      amount,
      note,
      paymentMethod,
      updatedAt: nowIso,
    });

    if (type === 'income') totalIncome += amount;
    else totalExpense += amount;
  }

  return {
    transactions,
    skippedCount,
    totalIncome,
    totalExpense,
  };
}
