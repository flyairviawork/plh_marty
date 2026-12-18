import test from 'node:test';
import assert from 'node:assert/strict';
import type { CalendarTask } from '../types';
import {
  buildBatchUpdateTaskRanges,
  chunkArray,
  formatGoogleApiError,
} from './sheetsBatch';

test('chunkArray splits large arrays into bounded chunks cleanly', () => {
  assert.deepEqual(chunkArray([], 100), []);
  assert.deepEqual(chunkArray([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.equal(chunkArray(Array.from({ length: 441 }, (_, i) => i), 500).length, 1);
  assert.equal(chunkArray(Array.from({ length: 1001 }, (_, i) => i), 500).length, 3);
});

test('buildBatchUpdateTaskRanges deduplicates rows, skips invalid rowIndex, and sorts by row', () => {
  const base: Omit<CalendarTask, 'rowIndex' | 'id' | 'title'> = {
    date: '2026-12-18',
    startTime: '09:00',
    endTime: '10:00',
    allDay: false,
    priority: 'medium',
    completed: false,
    note: '',
    color: 'blue',
    updatedAt: '2026-12-18T02:00:00.000Z',
    googleEventId: 'evt_1',
  };

  const ranges = buildBatchUpdateTaskRanges([
    { ...base, id: 'cv_10', title: 'Sau', rowIndex: 10 },
    { ...base, id: 'cv_bad', title: 'Header', rowIndex: 1 },
    { ...base, id: 'cv_native', title: 'Native', rowIndex: 0 },
    { ...base, id: 'cv_3', title: 'Truoc cu', rowIndex: 3 },
    { ...base, id: 'cv_3', title: 'Truoc moi', rowIndex: 3 },
  ]);

  assert.equal(ranges.length, 2);
  assert.equal(ranges[0].range, 'CongViec!A3:L3');
  assert.equal(ranges[0].values[0][1], 'Truoc moi');
  assert.equal(ranges[0].values[0][11], 'evt_1');
  assert.equal(ranges[1].range, 'CongViec!A10:L10');
  assert.equal(ranges[1].values[0][1], 'Sau');
});

test('formatGoogleApiError returns clear Vietnamese guidance for 429 quota errors', () => {
  const msg = formatGoogleApiError(
    429,
    "Quota exceeded for quota metric 'Write requests' and limit 'Write requests per minute per user' of service 'sheets.googleapis.com'",
    'Google Sheets'
  );
  assert.match(msg, /Google Sheets/);
  assert.match(msg, /30–60 giây/);
});
