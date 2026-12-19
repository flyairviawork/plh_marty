import type { SheetIdsMap } from '../types';

export const REQUIRED_SHEET_KEYS: ReadonlyArray<keyof SheetIdsMap> = [
  'ThuChi',
  'CongViec',
  'MucTieu',
  'TaiKhoan',
  'VayNo',
  'LichSuTraNo',
];

/**
 * Checks whether all 6 workspace sheet tabs already have known numeric sheetIds.
 * When true, routine syncs can skip the extra spreadsheet metadata round-trip
 * and go straight to `values:batchGet` (saving 1 full HTTP RTT per sync).
 */
export function hasAllRequiredSheetIds(sheetIds: SheetIdsMap | null | undefined): boolean {
  if (!sheetIds) return false;
  return REQUIRED_SHEET_KEYS.every((key) => typeof sheetIds[key] === 'number');
}

/**
 * Parses the starting 1-based row index from a Google Sheets `append` response `updatedRange`
 * (e.g. `'ThuChi'!A42:H42` -> 42, `VayNo!A2:J2` -> 2, `'CongViec'!A15:L18` -> 15).
 */
export function extractRowIndexFromUpdatedRange(
  updatedRange: string | null | undefined
): number | null {
  if (!updatedRange || typeof updatedRange !== 'string') return null;
  const bangIdx = updatedRange.lastIndexOf('!');
  const cellRange = bangIdx >= 0 ? updatedRange.slice(bangIdx + 1) : updatedRange;
  const match = cellRange.match(/^[A-Za-z]+(\d+)(?::[A-Za-z]+\d+)?$/);
  if (!match) return null;
  const row = Number.parseInt(match[1], 10);
  return Number.isFinite(row) && row >= 1 ? row : null;
}

/**
 * Updates local tab state immediately after a `deleteDimension` row deletion on Google Sheets:
 * removes the deleted row and shifts every subsequent row's `rowIndex` up by 1.
 */
export function applyRowDeletionShift<T extends { rowIndex: number }>(
  items: T[],
  deletedRowIndex: number
): T[] {
  if (deletedRowIndex <= 1) return items;
  const next: T[] = [];
  for (const item of items) {
    if (item.rowIndex === deletedRowIndex) continue;
    if (item.rowIndex > deletedRowIndex) {
      next.push({ ...item, rowIndex: item.rowIndex - 1 });
    } else {
      next.push(item);
    }
  }
  return next;
}

/**
 * Updates an existing row in local state (matching by rowIndex or id) or appends a newly inserted row.
 */
export function upsertRowItem<T extends { id: string; rowIndex: number }>(
  items: T[],
  nextItem: T
): T[] {
  let replaced = false;
  const updated = items.map((item) => {
    if (
      (nextItem.rowIndex > 1 && item.rowIndex === nextItem.rowIndex) ||
      (item.id && item.id === nextItem.id)
    ) {
      replaced = true;
      return nextItem;
    }
    return item;
  });
  return replaced ? updated : [...updated, nextItem];
}

/**
 * Executes async tasks with a bounded concurrency limit (e.g. 3 parallel Google Calendar requests),
 * preserving result order while respecting API rate limits.
 */
export async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const limit = Math.max(1, Math.min(Math.floor(concurrency), items.length));
  const results = new Array<R>(items.length);
  let cursor = 0;

  const runWorker = async () => {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= items.length) return;
      results[idx] = await worker(items[idx], idx);
    }
  };

  await Promise.all(Array.from({ length: limit }, () => runWorker()));
  return results;
}

/**
 * Prevents redundant background auto-sync triggers (e.g. rapid tab-focus + interval overlap)
 * when a fresh sync just completed within `minIntervalMs`.
 */
export function shouldSkipAutoSync(
  lastSyncTimestampMs: number,
  nowMs: number,
  minIntervalMs = 12_000
): boolean {
  if (lastSyncTimestampMs <= 0) return false;
  return nowMs - lastSyncTimestampMs < minIntervalMs;
}
