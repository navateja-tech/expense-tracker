import Dexie, { type Table } from 'dexie';
import type { BackupPayload, Expense, Product, ProductEvent, SettingRecord } from '../types';
import { toISODate } from '../utils/date';

export function newSyncId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export class TrackerDatabase extends Dexie {
  expenses!: Table<Expense, number>;
  products!: Table<Product, number>;
  productEvents!: Table<ProductEvent, number>;
  settings!: Table<SettingRecord, string>;

  constructor() {
    super('TracklyDB');

    this.version(1).stores({
      expenses: '++id, name, category, date, trackLifespan, productId, createdAt',
      products: '++id, name, category, status, boughtDate, startedDate, finishedDate',
      productEvents: '++id, productId, type, date, createdAt',
    });

    this.version(2)
      .stores({
        expenses: '++id, name, category, date, trackLifespan, productId, createdAt, isReimbursable, reimbursed',
        products: '++id, name, category, status, boughtDate, startedDate, finishedDate',
        productEvents: '++id, productId, type, date, createdAt',
        settings: 'key',
      })
      .upgrade(async (tx) => {
        await tx
          .table('expenses')
          .toCollection()
          .modify((exp: Expense) => {
            if (exp.isReimbursable === undefined) exp.isReimbursable = false;
            if (exp.reimbursed === undefined) exp.reimbursed = false;
          });
        await tx
          .table('products')
          .toCollection()
          .modify((prod: Product) => {
            if (prod.pausedDays === undefined) prod.pausedDays = 0;
          });
      });

    // Version 3: adds syncId (UUID) and updatedAt for Supabase cloud sync
    this.version(3)
      .stores({
        expenses: '++id, syncId, name, category, date, trackLifespan, productId, createdAt, updatedAt, isReimbursable, reimbursed',
        products: '++id, syncId, name, category, status, boughtDate, startedDate, finishedDate, updatedAt',
        productEvents: '++id, syncId, productId, type, date, createdAt, updatedAt',
        settings: 'key',
      })
      .upgrade(async (tx) => {
        const now = Date.now();
        await tx
          .table('expenses')
          .toCollection()
          .modify((exp: Expense) => {
            if (!exp.syncId) exp.syncId = newSyncId();
            if (!exp.updatedAt) exp.updatedAt = exp.createdAt || now;
          });
        await tx
          .table('products')
          .toCollection()
          .modify((prod: Product) => {
            if (!prod.syncId) prod.syncId = newSyncId();
            if (!prod.updatedAt) prod.updatedAt = now;
            if (prod.pausedDays === undefined) prod.pausedDays = 0;
          });
        await tx
          .table('productEvents')
          .toCollection()
          .modify((ev: ProductEvent) => {
            if (!ev.syncId) ev.syncId = newSyncId();
            if (!ev.updatedAt) ev.updatedAt = ev.createdAt || now;
          });
      });
  }
}

export const db = new TrackerDatabase();

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key);
  if (!row || row.value === undefined) return fallback;
  return row.value as T;
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
  await db.settings.put({ key, value, updatedAt: Date.now() });
}

export async function exportDatabaseJSON(): Promise<BackupPayload> {
  const [expenses, products, productEvents, settings] = await Promise.all([
    db.expenses.toArray(),
    db.products.toArray(),
    db.productEvents.toArray(),
    db.settings.toArray(),
  ]);

  const today = toISODate();
  await setSetting('lastBackupDate', today);

  const updatedSettings = await db.settings.toArray();

  return {
    version: 3,
    exportedAt: new Date().toISOString(),
    expenses,
    products,
    productEvents,
    settings: updatedSettings.length ? updatedSettings : settings,
  };
}

export function validateBackupPayload(data: unknown): BackupPayload {
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid JSON structure.');
  }
  const payload = data as Partial<BackupPayload>;
  if (
    !Array.isArray(payload.expenses) ||
    !Array.isArray(payload.products) ||
    !Array.isArray(payload.productEvents)
  ) {
    throw new Error('Backup is missing required tables.');
  }
  return {
    version: typeof payload.version === 'number' ? payload.version : 1,
    exportedAt: typeof payload.exportedAt === 'string' ? payload.exportedAt : new Date().toISOString(),
    expenses: payload.expenses,
    products: payload.products,
    productEvents: payload.productEvents,
    settings: Array.isArray(payload.settings) ? payload.settings : [],
  };
}

export async function importDatabaseJSON(
  payload: BackupPayload,
  mode: 'replace' | 'merge' = 'replace'
): Promise<void> {
  validateBackupPayload(payload);
  const now = Date.now();

  await db.transaction('rw', db.expenses, db.products, db.productEvents, db.settings, async () => {
    if (mode === 'replace') {
      await db.expenses.clear();
      await db.products.clear();
      await db.productEvents.clear();
      await db.settings.clear();

      if (payload.products.length > 0) {
        await db.products.bulkPut(
          payload.products.map((p) => ({
            ...p,
            syncId: p.syncId || newSyncId(),
            updatedAt: p.updatedAt || now,
          }))
        );
      }
      if (payload.expenses.length > 0) {
        await db.expenses.bulkPut(
          payload.expenses.map((e) => ({
            ...e,
            syncId: e.syncId || newSyncId(),
            updatedAt: e.updatedAt || e.createdAt || now,
          }))
        );
      }
      if (payload.productEvents.length > 0) {
        await db.productEvents.bulkPut(
          payload.productEvents.map((ev) => ({
            ...ev,
            syncId: ev.syncId || newSyncId(),
            updatedAt: ev.updatedAt || ev.createdAt || now,
          }))
        );
      }
      if (payload.settings && payload.settings.length > 0) {
        await db.settings.bulkPut(payload.settings);
      }
      return;
    }

    const productIdMap = new Map<number, number>();
    for (const prod of payload.products) {
      const oldId = prod.id;
      const { id: _ignore, ...rest } = prod;
      const newId = await db.products.add({
        ...rest,
        pausedDays: rest.pausedDays ?? 0,
        syncId: rest.syncId || newSyncId(),
        updatedAt: now,
      });
      if (oldId !== undefined) productIdMap.set(oldId, newId);
    }

    for (const ev of payload.productEvents) {
      const { id: _ignore, productId, ...rest } = ev;
      const mappedId = productIdMap.get(productId);
      if (mappedId !== undefined) {
        await db.productEvents.add({
          ...rest,
          productId: mappedId,
          syncId: rest.syncId || newSyncId(),
          updatedAt: now,
        });
      }
    }

    for (const exp of payload.expenses) {
      const { id: _ignore, productId, ...rest } = exp;
      await db.expenses.add({
        ...rest,
        isReimbursable: rest.isReimbursable ?? false,
        reimbursed: rest.reimbursed ?? false,
        productId: productId !== undefined ? productIdMap.get(productId) : undefined,
        syncId: rest.syncId || newSyncId(),
        updatedAt: now,
      });
    }

    if (payload.settings && payload.settings.length > 0) {
      for (const s of payload.settings) {
        const existing = await db.settings.get(s.key);
        if (!existing) await db.settings.put({ ...s, updatedAt: now });
      }
    }
  });
}

export async function clearAllData(): Promise<void> {
  await db.transaction('rw', db.expenses, db.products, db.productEvents, db.settings, async () => {
    await db.expenses.clear();
    await db.products.clear();
    await db.productEvents.clear();
    await db.settings.clear();
  });
}
