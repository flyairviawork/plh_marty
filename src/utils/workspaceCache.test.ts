import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearLastActiveTab,
  clearWorkspaceCache,
  loadLastActiveTab,
  loadWorkspaceCache,
  saveLastActiveTab,
  saveWorkspaceCache,
  type StorageLike,
} from './workspaceCache';
import { DEFAULT_ACCOUNT_PROFILE } from './sheetsCodec';

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

test('workspace cache round-trips non-secret snapshot per user email', () => {
  const storage = createMemoryStorage();
  const saved = saveWorkspaceCache(
    'User@Example.com',
    {
      spreadsheetId: 'sheet-123',
      spreadsheetTitle: 'Nhịp Sống - Quản Lý Cá Nhân',
      spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/sheet-123/edit',
      sheetIds: { ThuChi: 1, CongViec: 2, MucTieu: 3, TaiKhoan: 4 },
      transactions: [
        {
          id: 'tc-1',
          rowIndex: 2,
          date: '2026-12-17',
          type: 'expense',
          category: 'Ăn uống',
          amount: 55000,
          note: 'Phở sáng',
          paymentMethod: 'Tiền mặt',
          updatedAt: '2026-12-17T08:00:00.000Z',
        },
      ],
      tasks: [],
      goals: [],
      accountProfile: DEFAULT_ACCOUNT_PROFILE,
      lastSyncedAt: '08:30:00',
    },
    storage
  );

  assert.equal(saved, true);

  // Case-insensitive email lookup
  const loaded = loadWorkspaceCache('user@example.com', storage);
  assert.ok(loaded);
  assert.equal(loaded.spreadsheetId, 'sheet-123');
  assert.equal(loaded.transactions.length, 1);
  assert.equal(loaded.transactions[0].amount, 55000);
  assert.equal(loaded.lastSyncedAt, '08:30:00');

  // Verify no access token fields exist in serialized storage
  const rawStored = Array.from(storage.store.values()).join('\n');
  assert.equal(rawStored.includes('accessToken'), false);

  // Clearing removes user snapshot completely
  clearWorkspaceCache('user@example.com', storage);
  assert.equal(loadWorkspaceCache('user@example.com', storage), null);
});

test('workspace cache handles corrupted JSON safely', () => {
  const storage = createMemoryStorage();
  storage.setItem('nhipsong_workspace_cache_v1_user@example.com', '{broken json');
  assert.equal(loadWorkspaceCache('user@example.com', storage), null);
});

test('last active tab persistence validates allowed tabs', () => {
  const storage = createMemoryStorage();
  saveLastActiveTab('user@example.com', 'finance', storage);
  assert.equal(loadLastActiveTab('user@example.com', storage), 'finance');

  storage.setItem('nhipsong_active_tab_v1_user@example.com', 'invalid-tab');
  assert.equal(loadLastActiveTab('user@example.com', storage), null);

  clearLastActiveTab('user@example.com', storage);
  assert.equal(loadLastActiveTab('user@example.com', storage), null);
});
