import type {
  AccountProfile,
  CalendarTask,
  DebtRecord,
  DebtRepayment,
  DriveSpreadsheetItem,
  PersonalGoal,
  SheetIdsMap,
  SpreadsheetInfo,
  Transaction,
  WorkspaceData,
} from '../types';
import {
  ACCOUNT_HEADERS,
  CALENDAR_HEADERS,
  DEBTS_HEADERS,
  DEBT_HISTORY_HEADERS,
  FINANCE_HEADERS,
  GOALS_HEADERS,
  TAB_NAMES,
  parseAccountProfileRows,
  parseDebtRepaymentsRows,
  parseDebtsRows,
  parseGoalsRows,
  parseTasksRows,
  parseTransactionsRows,
  serializeAccountProfileRows,
  serializeDebtRepaymentRow,
  serializeDebtRow,
  serializeGoalRow,
  serializeTaskRow,
  serializeTransactionRow,
} from '../utils/sheetsCodec';
import { formatIsoDate } from '../utils/domainMath';
import {
  buildBatchUpdateTaskRanges,
  chunkArray,
  formatGoogleApiError,
} from '../utils/sheetsBatch';
import {
  extractRowIndexFromUpdatedRange,
  hasAllRequiredSheetIds,
} from '../utils/syncOptimizer';

export const DEFAULT_SPREADSHEET_TITLE = 'Nhịp Sống - Quản Lý Cá Nhân';

const META_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const verifiedSpreadsheetCache = new Map<
  string,
  { info: SpreadsheetInfo; verifiedAt: number }
>();

export function invalidateSpreadsheetMetaCache(spreadsheetId?: string): void {
  if (spreadsheetId) {
    verifiedSpreadsheetCache.delete(spreadsheetId);
  } else {
    verifiedSpreadsheetCache.clear();
  }
}

function getCachedSpreadsheetInfo(spreadsheetId: string): SpreadsheetInfo | null {
  const entry = verifiedSpreadsheetCache.get(spreadsheetId);
  if (!entry) return null;
  if (Date.now() - entry.verifiedAt > META_CACHE_TTL_MS) {
    verifiedSpreadsheetCache.delete(spreadsheetId);
    return null;
  }
  return entry.info;
}

function setCachedSpreadsheetInfo(info: SpreadsheetInfo): void {
  if (hasAllRequiredSheetIds(info.sheetIds)) {
    verifiedSpreadsheetCache.set(info.spreadsheetId, {
      info,
      verifiedAt: Date.now(),
    });
  }
}

export class AuthExpiredError extends Error {
  constructor(message = 'Phiên đăng nhập Google đã hết hạn. Vui lòng đăng nhập lại.') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function googleFetch(
  url: string,
  token: string,
  init?: RequestInit,
  maxRetries = 2
): Promise<Response> {
  const hasBody = init?.body !== undefined && init?.body !== null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers ?? {}),
      },
    });

    if (res.status === 401) {
      throw new AuthExpiredError();
    }

    if (res.status === 429 && attempt < maxRetries) {
      await waitMs(1200 * (attempt + 1));
      continue;
    }

    if (!res.ok) {
      let details = '';
      try {
        const errBody = await res.json();
        details = errBody?.error?.message || '';
      } catch {
        details = res.statusText;
      }
      const err = new Error(formatGoogleApiError(res.status, details, 'Google Sheets')) as Error & {
        status?: number;
      };
      err.status = res.status;
      throw err;
    }

    return res;
  }

  throw new Error(formatGoogleApiError(429, 'Quota exceeded', 'Google Sheets'));
}

/**
 * Lists all Google Spreadsheets created or opened with this app in the user's Google Drive.
 */
export async function listAppSpreadsheets(token: string): Promise<DriveSpreadsheetItem[]> {
  const q = encodeURIComponent(
    "mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false"
  );
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime,webViewLink)&orderBy=modifiedTime desc&pageSize=20`;
  const res = await googleFetch(url, token);
  const data = await res.json();
  return Array.isArray(data?.files) ? data.files : [];
}

/**
 * Searches Google Drive (scoped to files created/opened by this app) for our personal spreadsheet.
 */
export async function findAppSpreadsheet(token: string): Promise<SpreadsheetInfo | null> {
  const q = encodeURIComponent(
    `name = '${DEFAULT_SPREADSHEET_TITLE}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`
  );
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,webViewLink)&orderBy=modifiedTime desc&pageSize=5`;
  const res = await googleFetch(url, token);
  const data = await res.json();
  const file = data?.files?.[0];
  if (!file?.id) return null;

  return ensureSpreadsheetTabs(token, file.id);
}

/**
 * Creates a brand new Google Spreadsheet in the user's Google Drive with 3 structured tabs:
 * ThuChi, CongViec, MucTieu.
 */
export async function createAppSpreadsheet(token: string): Promise<SpreadsheetInfo> {
  const createRes = await googleFetch('https://sheets.googleapis.com/v4/spreadsheets', token, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: DEFAULT_SPREADSHEET_TITLE,
        locale: 'vi_VN',
      },
      sheets: [
        {
          properties: {
            title: TAB_NAMES.FINANCE,
            gridProperties: { frozenRowCount: 1 },
          },
        },
        {
          properties: {
            title: TAB_NAMES.CALENDAR,
            gridProperties: { frozenRowCount: 1 },
          },
        },
        {
          properties: {
            title: TAB_NAMES.GOALS,
            gridProperties: { frozenRowCount: 1 },
          },
        },
        {
          properties: {
            title: TAB_NAMES.ACCOUNT,
            gridProperties: { frozenRowCount: 1 },
          },
        },
        {
          properties: {
            title: TAB_NAMES.DEBTS,
            gridProperties: { frozenRowCount: 1 },
          },
        },
        {
          properties: {
            title: TAB_NAMES.DEBT_HISTORY,
            gridProperties: { frozenRowCount: 1 },
          },
        },
      ],
    }),
  });

  const created = await createRes.json();
  const spreadsheetId: string = created.spreadsheetId;
  const sheetIds = extractSheetIds(created.sheets || []);

  // Populate clean headers in all 6 tabs in a single batchUpdate
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: `${TAB_NAMES.FINANCE}!A1:H1`, values: [FINANCE_HEADERS] },
          { range: `${TAB_NAMES.CALENDAR}!A1:L1`, values: [CALENDAR_HEADERS] },
          { range: `${TAB_NAMES.GOALS}!A1:J1`, values: [GOALS_HEADERS] },
          { range: `${TAB_NAMES.ACCOUNT}!A1:C1`, values: [ACCOUNT_HEADERS] },
          { range: `${TAB_NAMES.DEBTS}!A1:J1`, values: [DEBTS_HEADERS] },
          { range: `${TAB_NAMES.DEBT_HISTORY}!A1:G1`, values: [DEBT_HISTORY_HEADERS] },
        ],
      }),
    }
  );

  // Format header rows cleanly (bold, subtle slate tint)
  const formatRequests = Object.values(sheetIds)
    .filter((id): id is number => typeof id === 'number')
    .map((sheetId) => ({
      repeatCell: {
        range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.94, green: 0.96, blue: 0.99 },
            textFormat: { bold: true, foregroundColor: { red: 0.06, green: 0.09, blue: 0.16 } },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat)',
      },
    }));

  if (formatRequests.length > 0) {
    try {
      await googleFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({ requests: formatRequests }),
        }
      );
    } catch {
      // Non-blocking cosmetic header formatting
    }
  }

  const createdInfo: SpreadsheetInfo = {
    spreadsheetId,
    title: created.properties?.title || DEFAULT_SPREADSHEET_TITLE,
    spreadsheetUrl:
      created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    sheetIds,
  };
  setCachedSpreadsheetInfo(createdInfo);
  return createdInfo;
}

function extractSheetIds(
  sheets: Array<{ properties?: { title?: string; sheetId?: number } }>
): SheetIdsMap {
  const map: SheetIdsMap = {};
  for (const s of sheets) {
    const title = s.properties?.title;
    const id = s.properties?.sheetId;
    if (typeof id !== 'number') continue;
    if (title === TAB_NAMES.FINANCE) map.ThuChi = id;
    if (title === TAB_NAMES.CALENDAR) map.CongViec = id;
    if (title === TAB_NAMES.GOALS) map.MucTieu = id;
    if (title === TAB_NAMES.ACCOUNT) map.TaiKhoan = id;
    if (title === TAB_NAMES.DEBTS) map.VayNo = id;
    if (title === TAB_NAMES.DEBT_HISTORY) map.LichSuTraNo = id;
  }
  return map;
}

/**
 * Inspects an existing Google Spreadsheet, creates any missing tabs
 * (ThuChi, CongViec, MucTieu, TaiKhoan, VayNo, LichSuTraNo),
 * and ensures their header rows exist without affecting existing data.
 */
export async function ensureSpreadsheetTabs(
  token: string,
  spreadsheetId: string,
  options?: { force?: boolean }
): Promise<SpreadsheetInfo> {
  if (!options?.force) {
    const cached = getCachedSpreadsheetInfo(spreadsheetId);
    if (cached) return cached;
  }

  const metaRes = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`,
    token
  );
  const meta = await metaRes.json();
  const existingSheets: Array<{ properties?: { title?: string; sheetId?: number } }> =
    meta.sheets || [];
  const existingTitles = new Set(existingSheets.map((s) => s.properties?.title));

  const requiredTabs = [
    { title: TAB_NAMES.FINANCE, headers: FINANCE_HEADERS, endCol: 'H' },
    { title: TAB_NAMES.CALENDAR, headers: CALENDAR_HEADERS, endCol: 'L' },
    { title: TAB_NAMES.GOALS, headers: GOALS_HEADERS, endCol: 'J' },
    { title: TAB_NAMES.ACCOUNT, headers: ACCOUNT_HEADERS, endCol: 'C' },
    { title: TAB_NAMES.DEBTS, headers: DEBTS_HEADERS, endCol: 'J' },
    { title: TAB_NAMES.DEBT_HISTORY, headers: DEBT_HISTORY_HEADERS, endCol: 'G' },
  ];

  const missingTabs = requiredTabs.filter((t) => !existingTitles.has(t.title));

  if (missingTabs.length > 0) {
    const addRes = await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTabs.map((t) => ({
            addSheet: {
              properties: {
                title: t.title,
                gridProperties: { frozenRowCount: 1 },
              },
            },
          })),
        }),
      }
    );
    const addBody = await addRes.json();
    const addedSheets: Array<{ properties?: { title?: string; sheetId?: number } }> = Array.isArray(
      addBody?.replies
    )
      ? addBody.replies
          .map((r: { addSheet?: { properties?: { title?: string; sheetId?: number } } }) =>
            r?.addSheet?.properties ? { properties: r.addSheet.properties } : null
          )
          .filter(
            (s: { properties?: { title?: string; sheetId?: number } } | null): s is {
              properties: { title?: string; sheetId?: number };
            } => Boolean(s)
          )
      : [];
    const addedSheetIds: number[] = addedSheets
      .map((s) => s.properties?.sheetId)
      .filter((id): id is number => typeof id === 'number');

    // Write headers and apply cosmetic formatting concurrently instead of sequentially
    const headerWritePromise = googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: missingTabs.map((t) => ({
            range: `${t.title}!A1:${t.endCol}1`,
            values: [t.headers],
          })),
        }),
      }
    );

    const formatPromise =
      addedSheetIds.length > 0
        ? googleFetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
            token,
            {
              method: 'POST',
              body: JSON.stringify({
                requests: addedSheetIds.map((sheetId) => ({
                  repeatCell: {
                    range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
                    cell: {
                      userEnteredFormat: {
                        backgroundColor: { red: 0.94, green: 0.96, blue: 0.99 },
                        textFormat: {
                          bold: true,
                          foregroundColor: { red: 0.06, green: 0.09, blue: 0.16 },
                        },
                      },
                    },
                    fields: 'userEnteredFormat(backgroundColor,textFormat)',
                  },
                })),
              }),
            }
          ).catch(() => {
            // Non-blocking cosmetic header formatting
          })
        : Promise.resolve();

    await Promise.all([headerWritePromise, formatPromise]);

    const combinedInfo: SpreadsheetInfo = {
      spreadsheetId,
      title: meta.properties?.title || DEFAULT_SPREADSHEET_TITLE,
      spreadsheetUrl:
        meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
      sheetIds: extractSheetIds([...existingSheets, ...addedSheets]),
    };
    setCachedSpreadsheetInfo(combinedInfo);
    return combinedInfo;
  }

  const info: SpreadsheetInfo = {
    spreadsheetId,
    title: meta.properties?.title || DEFAULT_SPREADSHEET_TITLE,
    spreadsheetUrl:
      meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    sheetIds: extractSheetIds(existingSheets),
  };
  setCachedSpreadsheetInfo(info);
  return info;
}

/**
 * Pulls live 2-way data from all 6 tabs (ThuChi, CongViec, MucTieu, TaiKhoan, VayNo, LichSuTraNo)
 * in a single `values:batchGet` request when tab metadata is already verified.
 * Automatically falls back to `ensureSpreadsheetTabs` if any tab is missing.
 */
export async function fetchWorkspaceData(
  token: string,
  spreadsheetId: string,
  options?: {
    forceVerifyTabs?: boolean;
    knownInfo?: SpreadsheetInfo | null;
  }
): Promise<WorkspaceData> {
  let info: SpreadsheetInfo | null = null;
  if (!options?.forceVerifyTabs) {
    if (options?.knownInfo && hasAllRequiredSheetIds(options.knownInfo.sheetIds)) {
      info = options.knownInfo;
      setCachedSpreadsheetInfo(info);
    } else {
      info = getCachedSpreadsheetInfo(spreadsheetId);
    }
  }

  if (!info) {
    info = await ensureSpreadsheetTabs(token, spreadsheetId, {
      force: options?.forceVerifyTabs,
    });
  }

  const ranges = [
    `${TAB_NAMES.FINANCE}!A1:H5000`,
    `${TAB_NAMES.CALENDAR}!A1:L5000`,
    `${TAB_NAMES.GOALS}!A1:J1000`,
    `${TAB_NAMES.ACCOUNT}!A1:C100`,
    `${TAB_NAMES.DEBTS}!A1:J2000`,
    `${TAB_NAMES.DEBT_HISTORY}!A1:G5000`,
  ];
  const query = `${ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&')}&fields=valueRanges.values`;
  const batchUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${query}`;

  let res: Response;
  try {
    res = await googleFetch(batchUrl, token);
  } catch (err) {
    const status = (err as { status?: number })?.status;
    // If a tab was deleted or renamed externally in Google Sheets, recreate missing tabs and retry once
    if (status === 400 && !options?.forceVerifyTabs) {
      invalidateSpreadsheetMetaCache(spreadsheetId);
      info = await ensureSpreadsheetTabs(token, spreadsheetId, { force: true });
      res = await googleFetch(batchUrl, token);
    } else {
      throw err;
    }
  }

  const data = await res.json();
  const valueRanges: Array<{ values?: string[][] }> = data.valueRanges || [];
  const todayIso = formatIsoDate(new Date());

  const financeRows = valueRanges[0]?.values || [];
  const calendarRows = valueRanges[1]?.values || [];
  const goalsRows = valueRanges[2]?.values || [];
  const accountRows = valueRanges[3]?.values || [];
  const debtsRows = valueRanges[4]?.values || [];
  const debtHistoryRows = valueRanges[5]?.values || [];

  // Ensure headers exist if user cleared row 1 in Sheets (or upgrade 11-col CongViec to 12-col with GoogleEventID)
  const headerFixes: Array<{ range: string; values: string[][] }> = [];
  if (financeRows.length === 0) {
    headerFixes.push({ range: `${TAB_NAMES.FINANCE}!A1:H1`, values: [FINANCE_HEADERS] });
  }
  if (calendarRows.length === 0 || (calendarRows[0]?.length ?? 0) < CALENDAR_HEADERS.length) {
    headerFixes.push({ range: `${TAB_NAMES.CALENDAR}!A1:L1`, values: [CALENDAR_HEADERS] });
  }
  if (goalsRows.length === 0) {
    headerFixes.push({ range: `${TAB_NAMES.GOALS}!A1:J1`, values: [GOALS_HEADERS] });
  }
  if (accountRows.length === 0) {
    headerFixes.push({ range: `${TAB_NAMES.ACCOUNT}!A1:C1`, values: [ACCOUNT_HEADERS] });
  }
  if (debtsRows.length === 0) {
    headerFixes.push({ range: `${TAB_NAMES.DEBTS}!A1:J1`, values: [DEBTS_HEADERS] });
  }
  if (debtHistoryRows.length === 0) {
    headerFixes.push({ range: `${TAB_NAMES.DEBT_HISTORY}!A1:G1`, values: [DEBT_HISTORY_HEADERS] });
  }
  if (headerFixes.length > 0) {
    // Non-blocking header self-healing so UI renders immediately without waiting for an extra write RTT
    void googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: headerFixes,
        }),
      }
    ).catch(() => {
      // Non-critical self-heal retry on next sync
    });
  }

  return {
    transactions: parseTransactionsRows(financeRows, todayIso),
    tasks: parseTasksRows(calendarRows, todayIso),
    goals: parseGoalsRows(goalsRows, todayIso),
    debts: parseDebtsRows(debtsRows, todayIso),
    debtRepayments: parseDebtRepaymentsRows(debtHistoryRows, todayIso),
    accountProfile: parseAccountProfileRows(accountRows),
    sheetIds: info.sheetIds,
    spreadsheetTitle: info.title,
    spreadsheetUrl: info.spreadsheetUrl,
  };
}

export async function saveAccountProfileToSheet(
  token: string,
  spreadsheetId: string,
  profile: AccountProfile
): Promise<void> {
  const rows = serializeAccountProfileRows(profile);
  const range = `${TAB_NAMES.ACCOUNT}!A1:C${rows.length}`;
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      range
    )}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({ values: rows }),
    }
  );
}

export async function appendTransactionToSheet(
  token: string,
  spreadsheetId: string,
  tx: Omit<Transaction, 'rowIndex'>
): Promise<number | null> {
  const res = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      `${TAB_NAMES.FINANCE}!A:H`
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS&fields=updates.updatedRange`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values: [serializeTransactionRow(tx)] }),
    }
  );
  const body = await res.json().catch(() => null);
  return extractRowIndexFromUpdatedRange(body?.updates?.updatedRange);
}

/**
 * Appends multiple transactions to ThuChi in batched append calls (up to 500 rows per write request).
 */
export async function appendTransactionsBatchToSheet(
  token: string,
  spreadsheetId: string,
  transactions: Array<Omit<Transaction, 'rowIndex'>>
): Promise<void> {
  if (transactions.length === 0) return;
  const chunks = chunkArray(transactions, 500);
  for (const chunk of chunks) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
        `${TAB_NAMES.FINANCE}!A:H`
      )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ values: chunk.map(serializeTransactionRow) }),
      }
    );
  }
}

export async function updateTransactionInSheet(
  token: string,
  spreadsheetId: string,
  tx: Transaction
): Promise<void> {
  const range = `${TAB_NAMES.FINANCE}!A${tx.rowIndex}:H${tx.rowIndex}`;
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      range
    )}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [serializeTransactionRow(tx)] }),
    }
  );
}

export async function appendTaskToSheet(
  token: string,
  spreadsheetId: string,
  task: Omit<CalendarTask, 'rowIndex'>
): Promise<number | null> {
  const res = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      `${TAB_NAMES.CALENDAR}!A:L`
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS&fields=updates.updatedRange`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values: [serializeTaskRow(task)] }),
    }
  );
  const body = await res.json().catch(() => null);
  return extractRowIndexFromUpdatedRange(body?.updates?.updatedRange);
}

export async function updateTaskInSheet(
  token: string,
  spreadsheetId: string,
  task: CalendarTask
): Promise<void> {
  const range = `${TAB_NAMES.CALENDAR}!A${task.rowIndex}:L${task.rowIndex}`;
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      range
    )}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [serializeTaskRow(task)] }),
    }
  );
}

/**
 * Appends many tasks to CongViec in batched append calls (up to 500 rows per single Sheets write request),
 * preventing HTTP 429 "Write requests per minute per user" quota errors during bulk Calendar sync.
 */
export async function appendTasksBatchToSheet(
  token: string,
  spreadsheetId: string,
  tasks: Array<Omit<CalendarTask, 'rowIndex'>>
): Promise<void> {
  if (tasks.length === 0) return;
  const chunks = chunkArray(tasks, 500);
  for (const chunk of chunks) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
        `${TAB_NAMES.CALENDAR}!A:L`
      )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ values: chunk.map(serializeTaskRow) }),
      }
    );
  }
}

/**
 * Updates many existing CongViec rows in batched values:batchUpdate calls (up to 200 rows per single write request).
 */
export async function updateTasksBatchInSheet(
  token: string,
  spreadsheetId: string,
  tasks: CalendarTask[]
): Promise<void> {
  const dataEntries = buildBatchUpdateTaskRanges(tasks);
  if (dataEntries.length === 0) return;
  const chunks = chunkArray(dataEntries, 200);
  for (const chunk of chunks) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: chunk,
        }),
      }
    );
  }
}

export async function appendGoalToSheet(
  token: string,
  spreadsheetId: string,
  goal: Omit<PersonalGoal, 'rowIndex'>
): Promise<number | null> {
  const res = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      `${TAB_NAMES.GOALS}!A:J`
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS&fields=updates.updatedRange`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values: [serializeGoalRow(goal)] }),
    }
  );
  const body = await res.json().catch(() => null);
  return extractRowIndexFromUpdatedRange(body?.updates?.updatedRange);
}

export async function updateGoalInSheet(
  token: string,
  spreadsheetId: string,
  goal: PersonalGoal
): Promise<void> {
  const range = `${TAB_NAMES.GOALS}!A${goal.rowIndex}:J${goal.rowIndex}`;
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      range
    )}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [serializeGoalRow(goal)] }),
    }
  );
}

export async function deleteSheetRow(
  token: string,
  spreadsheetId: string,
  sheetId: number,
  rowIndex: number
): Promise<void> {
  if (rowIndex <= 1) {
    throw new Error('Không thể xóa dòng tiêu đề của bảng tính.');
  }
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId,
                dimension: 'ROWS',
                startIndex: rowIndex - 1, // 0-based inclusive
                endIndex: rowIndex, // 0-based exclusive
              },
            },
          },
        ],
      }),
    }
  );
}

export async function appendDebtToSheet(
  token: string,
  spreadsheetId: string,
  debt: Omit<DebtRecord, 'rowIndex'>
): Promise<number | null> {
  const res = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      `${TAB_NAMES.DEBTS}!A:J`
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS&fields=updates.updatedRange`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values: [serializeDebtRow(debt)] }),
    }
  );
  const body = await res.json().catch(() => null);
  return extractRowIndexFromUpdatedRange(body?.updates?.updatedRange);
}

export async function updateDebtInSheet(
  token: string,
  spreadsheetId: string,
  debt: DebtRecord
): Promise<void> {
  const range = `${TAB_NAMES.DEBTS}!A${debt.rowIndex}:J${debt.rowIndex}`;
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      range
    )}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [serializeDebtRow(debt)] }),
    }
  );
}

/**
 * Records a loan repayment across up to 3 tabs concurrently (~3x faster than sequential writes):
 * 1. Appends repayment log to LichSuTraNo
 * 2. Updates da_tra, con_lai, trang_thai on VayNo
 * 3. Optionally appends corresponding expense transaction to ThuChi
 */
export async function recordDebtRepaymentInSheet(
  token: string,
  spreadsheetId: string,
  params: {
    updatedDebt: DebtRecord;
    repayment: Omit<DebtRepayment, 'rowIndex'>;
    expenseTransaction?: Omit<Transaction, 'rowIndex'>;
  }
): Promise<{ repaymentRowIndex: number | null; expenseRowIndex: number | null }> {
  const appendRepaymentPromise = googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      `${TAB_NAMES.DEBT_HISTORY}!A:G`
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS&fields=updates.updatedRange`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values: [serializeDebtRepaymentRow(params.repayment)] }),
    }
  ).then(async (res) => {
    const body = await res.json().catch(() => null);
    return extractRowIndexFromUpdatedRange(body?.updates?.updatedRange);
  });

  const updateDebtPromise = updateDebtInSheet(token, spreadsheetId, params.updatedDebt);

  const appendExpensePromise = params.expenseTransaction
    ? appendTransactionToSheet(token, spreadsheetId, params.expenseTransaction)
    : Promise.resolve(null);

  const [repaymentRowIndex, , expenseRowIndex] = await Promise.all([
    appendRepaymentPromise,
    updateDebtPromise,
    appendExpensePromise,
  ]);

  return { repaymentRowIndex, expenseRowIndex };
}

/**
 * Appends multiple goals to MucTieu in batched append calls (up to 500 rows per write request).
 */
export async function appendGoalsBatchToSheet(
  token: string,
  spreadsheetId: string,
  goals: Array<Omit<PersonalGoal, 'rowIndex'>>
): Promise<void> {
  if (goals.length === 0) return;
  const chunks = chunkArray(goals, 500);
  for (const chunk of chunks) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
        `${TAB_NAMES.GOALS}!A:J`
      )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ values: chunk.map(serializeGoalRow) }),
      }
    );
  }
}

/**
 * Appends multiple loan records to VayNo in batched append calls (up to 500 rows per write request).
 */
export async function appendDebtsBatchToSheet(
  token: string,
  spreadsheetId: string,
  debts: Array<Omit<DebtRecord, 'rowIndex'>>
): Promise<void> {
  if (debts.length === 0) return;
  const chunks = chunkArray(debts, 500);
  for (const chunk of chunks) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
        `${TAB_NAMES.DEBTS}!A:J`
      )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ values: chunk.map(serializeDebtRow) }),
      }
    );
  }
}


