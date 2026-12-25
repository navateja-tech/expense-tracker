import { useEffect, useState } from 'react';
import { db, getSetting, newSyncId, setSetting } from './database';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Category, ProductEventType, ProductStatus, UnitType } from '../types';

export type SyncState =
  | 'unconfigured'
  | 'signed-out'
  | 'offline'
  | 'syncing'
  | 'synced'
  | 'error';

export interface SyncStatusSnapshot {
  state: SyncState;
  lastSyncedAt: string | null;
  errorMessage: string | null;
}

type PendingDelete = {
  table: 'expenses' | 'products' | 'product_events';
  id: string;
};

const LOCAL_ONLY_SETTINGS = new Set([
  'lastSyncedAt',
  'pendingDeletes',
  'cloudMigratedForUser',
]);

let currentSnapshot: SyncStatusSnapshot = {
  state: isSupabaseConfigured ? 'signed-out' : 'unconfigured',
  lastSyncedAt: null,
  errorMessage: null,
};

let activeSyncPromise: Promise<void> | null = null;
let syncDebounceTimer: number | null = null;
const listeners = new Set<(snap: SyncStatusSnapshot) => void>();

function emit(patch: Partial<SyncStatusSnapshot>) {
  currentSnapshot = { ...currentSnapshot, ...patch };
  for (const listener of listeners) {
    listener(currentSnapshot);
  }
}

export function subscribeSyncStatus(listener: (snap: SyncStatusSnapshot) => void): () => void {
  listeners.add(listener);
  listener(currentSnapshot);
  return () => listeners.delete(listener);
}

export function useSyncStatus(): SyncStatusSnapshot {
  const [snap, setSnap] = useState<SyncStatusSnapshot>(currentSnapshot);
  useEffect(() => subscribeSyncStatus(setSnap), []);
  return snap;
}

export async function queueRemoteDelete(
  table: 'expenses' | 'products' | 'product_events',
  syncId?: string
): Promise<void> {
  if (!syncId) return;
  const list = await getSetting<PendingDelete[]>('pendingDeletes', []);
  if (!list.some((item) => item.table === table && item.id === syncId)) {
    list.push({ table, id: syncId });
    await setSetting('pendingDeletes', list);
  }
}

async function flushPendingDeletes(userId: string): Promise<void> {
  if (!supabase) return;
  const list = await getSetting<PendingDelete[]>('pendingDeletes', []);
  if (list.length === 0) return;

  const remaining: PendingDelete[] = [];
  for (const item of list) {
    const { error } = await supabase
      .from(item.table)
      .delete()
      .eq('id', item.id)
      .eq('user_id', userId);
    if (error) remaining.push(item);
  }

  await setSetting('pendingDeletes', remaining);
}

async function ensureLocalSyncIds(): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.expenses, db.products, db.productEvents, async () => {
    const products = await db.products.toArray();
    for (const p of products) {
      if (!p.syncId && p.id !== undefined) {
        await db.products.update(p.id, { syncId: newSyncId(), updatedAt: p.updatedAt || now });
      }
    }
    const expenses = await db.expenses.toArray();
    for (const e of expenses) {
      if (!e.syncId && e.id !== undefined) {
        await db.expenses.update(e.id, { syncId: newSyncId(), updatedAt: e.updatedAt || now });
      }
    }
    const events = await db.productEvents.toArray();
    for (const ev of events) {
      if (!ev.syncId && ev.id !== undefined) {
        await db.productEvents.update(ev.id, { syncId: newSyncId(), updatedAt: ev.updatedAt || now });
      }
    }
  });
}

/**
 * Pushes all local records created/updated since lastSyncedAt (or everything
 * on first migration) into Supabase.
 */
async function pushToCloud(userId: string, pushAll: boolean, sinceMs: number): Promise<void> {
  if (!supabase) return;

  await ensureLocalSyncIds();

  const [products, expenses, events, settings] = await Promise.all([
    db.products.toArray(),
    db.expenses.toArray(),
    db.productEvents.toArray(),
    db.settings.toArray(),
  ]);

  const productSyncIdByLocalId = new Map<number, string>();
  for (const p of products) {
    if (p.id !== undefined && p.syncId) {
      productSyncIdByLocalId.set(p.id, p.syncId);
    }
  }

  // 1. Products
  const productsToPush = products.filter(
    (p) => p.syncId && (pushAll || (p.updatedAt ?? 0) > sinceMs)
  );
  if (productsToPush.length > 0) {
    const { error } = await supabase.from('products').upsert(
      productsToPush.map((p) => ({
        id: p.syncId!,
        user_id: userId,
        name: p.name,
        category: p.category,
        price: p.price,
        quantity: p.quantity ?? null,
        unit: p.unit ?? null,
        status: p.status,
        bought_date: p.boughtDate,
        started_date: p.startedDate ?? null,
        finished_date: p.finishedDate ?? null,
        paused_days: p.pausedDays ?? 0,
        last_paused_at: p.lastPausedAt ?? null,
        total_days: p.totalDays ?? null,
        cost_per_day: p.costPerDay ?? null,
        notes: p.notes ?? null,
        updated_at: new Date(p.updatedAt || Date.now()).toISOString(),
      })),
      { onConflict: 'id' }
    );
    if (error) throw error;
  }

  // 2. Expenses
  const expensesToPush = expenses.filter(
    (e) => e.syncId && (pushAll || (e.updatedAt ?? 0) > sinceMs)
  );
  if (expensesToPush.length > 0) {
    const { error } = await supabase.from('expenses').upsert(
      expensesToPush.map((e) => ({
        id: e.syncId!,
        user_id: userId,
        name: e.name,
        amount: e.amount,
        category: e.category,
        date: e.date,
        track_lifespan: Boolean(e.trackLifespan),
        product_id: e.productId !== undefined ? productSyncIdByLocalId.get(e.productId) ?? null : null,
        quantity: e.quantity ?? null,
        unit: e.unit ?? null,
        is_reimbursable: Boolean(e.isReimbursable),
        reimbursed: Boolean(e.reimbursed),
        person_name: e.personName ?? null,
        notes: e.notes ?? null,
        created_at: new Date(e.createdAt || Date.now()).toISOString(),
        updated_at: new Date(e.updatedAt || Date.now()).toISOString(),
      })),
      { onConflict: 'id' }
    );
    if (error) throw error;
  }

  // 3. Product Events
  const eventsToPush = events.filter(
    (ev) =>
      ev.syncId &&
      productSyncIdByLocalId.has(ev.productId) &&
      (pushAll || (ev.updatedAt ?? 0) > sinceMs)
  );
  if (eventsToPush.length > 0) {
    const { error } = await supabase.from('product_events').upsert(
      eventsToPush.map((ev) => ({
        id: ev.syncId!,
        user_id: userId,
        product_id: productSyncIdByLocalId.get(ev.productId)!,
        type: ev.type,
        date: ev.date,
        note: ev.note ?? null,
        created_at: new Date(ev.createdAt || Date.now()).toISOString(),
        updated_at: new Date(ev.updatedAt || Date.now()).toISOString(),
      })),
      { onConflict: 'id' }
    );
    if (error) throw error;
  }

  // 4. Settings
  const settingsToPush = settings.filter(
    (s) => !LOCAL_ONLY_SETTINGS.has(s.key) && (pushAll || (s.updatedAt ?? 0) > sinceMs)
  );
  if (settingsToPush.length > 0) {
    const { error } = await supabase.from('settings').upsert(
      settingsToPush.map((s) => ({
        user_id: userId,
        key: s.key,
        value: s.value,
        updated_at: new Date(s.updatedAt || Date.now()).toISOString(),
      })),
      { onConflict: 'user_id,key' }
    );
    if (error) throw error;
  }
}

/**
 * Pulls remote rows updated after lastSyncedISO into Dexie cache.
 */
async function pullFromCloud(userId: string, lastSyncedISO: string | null): Promise<void> {
  if (!supabase) return;

  const prodQuery = supabase.from('products').select('*').eq('user_id', userId);
  const expQuery = supabase.from('expenses').select('*').eq('user_id', userId);
  const evQuery = supabase.from('product_events').select('*').eq('user_id', userId);
  const setQuery = supabase.from('settings').select('*').eq('user_id', userId);

  if (lastSyncedISO) {
    prodQuery.gt('updated_at', lastSyncedISO);
    expQuery.gt('updated_at', lastSyncedISO);
    evQuery.gt('updated_at', lastSyncedISO);
    setQuery.gt('updated_at', lastSyncedISO);
  }

  const [prodRes, expRes, evRes, setRes] = await Promise.all([
    prodQuery,
    expQuery,
    evQuery,
    setQuery,
  ]);

  if (prodRes.error) throw prodRes.error;
  if (expRes.error) throw expRes.error;
  if (evRes.error) throw evRes.error;
  if (setRes.error) throw setRes.error;

  await db.transaction('rw', db.products, db.expenses, db.productEvents, db.settings, async () => {
    // 1. Merge products
    const localIdBySyncId = new Map<string, number>();
    const existingProducts = await db.products.toArray();
    for (const p of existingProducts) {
      if (p.syncId && p.id !== undefined) localIdBySyncId.set(p.syncId, p.id);
    }

    for (const row of prodRes.data ?? []) {
      const remoteUpdated = new Date(row.updated_at).getTime();
      const existingId = localIdBySyncId.get(row.id);
      const mapped = {
        syncId: row.id as string,
        name: row.name as string,
        category: row.category as Category,
        price: Number(row.price),
        quantity: row.quantity !== null ? Number(row.quantity) : undefined,
        unit: (row.unit as UnitType) || undefined,
        status: row.status as ProductStatus,
        boughtDate: row.bought_date as string,
        startedDate: (row.started_date as string) || undefined,
        finishedDate: (row.finished_date as string) || undefined,
        pausedDays: Number(row.paused_days ?? 0),
        lastPausedAt: (row.last_paused_at as string) || undefined,
        totalDays: row.total_days !== null ? Number(row.total_days) : undefined,
        costPerDay: row.cost_per_day !== null ? Number(row.cost_per_day) : undefined,
        notes: (row.notes as string) || undefined,
        updatedAt: remoteUpdated,
      };

      if (existingId !== undefined) {
        const local = await db.products.get(existingId);
        if (!local || remoteUpdated >= (local.updatedAt ?? 0)) {
          await db.products.update(existingId, mapped);
        }
      } else {
        const newId = await db.products.add(mapped);
        localIdBySyncId.set(row.id, newId);
      }
    }

    // 2. Merge expenses
    const existingExpenses = await db.expenses.toArray();
    const expIdBySyncId = new Map<string, number>();
    for (const e of existingExpenses) {
      if (e.syncId && e.id !== undefined) expIdBySyncId.set(e.syncId, e.id);
    }

    for (const row of expRes.data ?? []) {
      const remoteUpdated = new Date(row.updated_at).getTime();
      const existingId = expIdBySyncId.get(row.id);
      const mapped = {
        syncId: row.id as string,
        name: row.name as string,
        amount: Number(row.amount),
        category: row.category as Category,
        date: row.date as string,
        trackLifespan: Boolean(row.track_lifespan),
        productId: row.product_id ? localIdBySyncId.get(row.product_id) : undefined,
        quantity: row.quantity !== null ? Number(row.quantity) : undefined,
        unit: (row.unit as UnitType) || undefined,
        isReimbursable: Boolean(row.is_reimbursable),
        reimbursed: Boolean(row.reimbursed),
        personName: (row.person_name as string) || undefined,
        notes: (row.notes as string) || undefined,
        createdAt: new Date(row.created_at).getTime(),
        updatedAt: remoteUpdated,
      };

      if (existingId !== undefined) {
        const local = await db.expenses.get(existingId);
        if (!local || remoteUpdated >= (local.updatedAt ?? 0)) {
          await db.expenses.update(existingId, mapped);
        }
      } else {
        await db.expenses.add(mapped);
      }
    }

    // 3. Merge product events
    const existingEvents = await db.productEvents.toArray();
    const evIdBySyncId = new Map<string, number>();
    for (const ev of existingEvents) {
      if (ev.syncId && ev.id !== undefined) evIdBySyncId.set(ev.syncId, ev.id);
    }

    for (const row of evRes.data ?? []) {
      const localProdId = localIdBySyncId.get(row.product_id);
      if (localProdId === undefined) continue;
      const remoteUpdated = new Date(row.updated_at).getTime();
      const existingId = evIdBySyncId.get(row.id);
      const mapped = {
        syncId: row.id as string,
        productId: localProdId,
        type: row.type as ProductEventType,
        date: row.date as string,
        note: (row.note as string) || undefined,
        createdAt: new Date(row.created_at).getTime(),
        updatedAt: remoteUpdated,
      };

      if (existingId !== undefined) {
        const local = await db.productEvents.get(existingId);
        if (!local || remoteUpdated >= (local.updatedAt ?? 0)) {
          await db.productEvents.update(existingId, mapped);
        }
      } else {
        await db.productEvents.add(mapped);
      }
    }

    // 4. Merge settings
    for (const row of setRes.data ?? []) {
      if (LOCAL_ONLY_SETTINGS.has(row.key)) continue;
      const remoteUpdated = new Date(row.updated_at).getTime();
      const local = await db.settings.get(row.key);
      if (!local || remoteUpdated >= (local.updatedAt ?? 0)) {
        await db.settings.put({
          key: row.key as string,
          value: row.value,
          updatedAt: remoteUpdated,
        });
      }
    }
  });
}

export async function syncNow(explicitUserId?: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    emit({ state: 'unconfigured', errorMessage: null });
    return;
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emit({ state: 'offline', errorMessage: null });
    return;
  }

  if (activeSyncPromise) return activeSyncPromise;

  activeSyncPromise = (async () => {
    try {
      let userId = explicitUserId;
      if (!userId) {
        const { data } = await supabase.auth.getUser();
        userId = data.user?.id;
      }

      if (!userId) {
        emit({ state: 'signed-out', errorMessage: null });
        return;
      }

      emit({ state: 'syncing', errorMessage: null });

      const lastSyncedISO = await getSetting<string | null>('lastSyncedAt', null);
      const lastSyncedMs = lastSyncedISO ? new Date(lastSyncedISO).getTime() : 0;
      const migratedFor = await getSetting<string | null>('cloudMigratedForUser', null);
      const shouldPushAll = migratedFor !== userId;

      await flushPendingDeletes(userId);
      await pushToCloud(userId, shouldPushAll, lastSyncedMs);
      await pullFromCloud(userId, shouldPushAll ? null : lastSyncedISO);

      const nowISO = new Date().toISOString();
      await setSetting('lastSyncedAt', nowISO);
      if (shouldPushAll) {
        await setSetting('cloudMigratedForUser', userId);
      }

      emit({ state: 'synced', lastSyncedAt: nowISO, errorMessage: null });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed';
      emit({ state: navigator.onLine ? 'error' : 'offline', errorMessage: msg });
    } finally {
      activeSyncPromise = null;
    }
  })();

  return activeSyncPromise;
}

export function scheduleBackgroundSync(): void {
  if (!isSupabaseConfigured || !supabase) return;
  if (syncDebounceTimer !== null) window.clearTimeout(syncDebounceTimer);
  syncDebounceTimer = window.setTimeout(() => {
    syncDebounceTimer = null;
    syncNow().catch(() => {});
  }, 600);
}
