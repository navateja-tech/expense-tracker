import { db, newSyncId } from './database';
import { queueRemoteDelete, scheduleBackgroundSync } from './sync';
import type {
  Category,
  Expense,
  Product,
  ProductEvent,
  ProductEventType,
  UnitType,
} from '../types';
import { diffDaysInclusive, parseISODate, toISODate } from '../utils/date';
import { getEffectiveUsageDays } from '../utils/units';

export interface AddExpenseInput {
  name: string;
  amount: number;
  category: Category;
  date: string;
  trackLifespan: boolean;
  startUsingToday: boolean;
  isReimbursable?: boolean;
  personName?: string;
  quantity?: number;
  unit?: UnitType;
  notes?: string;
}

export interface DeletedExpenseSnapshot {
  expense: Expense;
  product?: Product;
  events: ProductEvent[];
}

export async function addExpenseWithOptionalProduct(input: AddExpenseInput): Promise<void> {
  const cleanName = input.name.trim();
  const now = Date.now();
  const cleanQty = input.quantity && input.quantity > 0 ? input.quantity : undefined;
  const cleanUnit = cleanQty ? input.unit : undefined;

  await db.transaction('rw', db.expenses, db.products, db.productEvents, async () => {
    let productId: number | undefined;

    if (input.trackLifespan) {
      const status = input.startUsingToday ? 'active' : 'unopened';
      productId = await db.products.add({
        syncId: newSyncId(),
        name: cleanName,
        category: input.category,
        price: input.amount,
        status,
        boughtDate: input.date,
        startedDate: input.startUsingToday ? input.date : undefined,
        costPerDay: input.startUsingToday ? input.amount : undefined,
        pausedDays: 0,
        quantity: cleanQty,
        unit: cleanUnit,
        updatedAt: now,
      });

      await db.productEvents.add({
        syncId: newSyncId(),
        productId,
        type: 'bought',
        date: input.date,
        note: `Purchased for ₹${Math.round(input.amount)}`,
        createdAt: now,
        updatedAt: now,
      });

      if (input.startUsingToday) {
        await db.productEvents.add({
          syncId: newSyncId(),
          productId,
          type: 'started',
          date: input.date,
          createdAt: now + 1,
          updatedAt: now + 1,
        });
      }
    }

    await db.expenses.add({
      syncId: newSyncId(),
      name: cleanName,
      amount: input.amount,
      category: input.category,
      date: input.date,
      trackLifespan: input.trackLifespan,
      productId,
      createdAt: now,
      updatedAt: now,
      isReimbursable: Boolean(input.isReimbursable),
      reimbursed: false,
      personName: input.isReimbursable ? input.personName?.trim() || 'Someone' : undefined,
      quantity: cleanQty,
      unit: cleanUnit,
      notes: input.notes?.trim() || undefined,
    });
  });

  scheduleBackgroundSync();
}

export async function updateExpense(
  expenseId: number,
  updates: Pick<Expense, 'name' | 'amount' | 'category' | 'date'>
): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.expenses, db.products, async () => {
    const existing = await db.expenses.get(expenseId);
    if (!existing) return;

    const cleanName = updates.name.trim();
    await db.expenses.update(expenseId, {
      name: cleanName,
      amount: updates.amount,
      category: updates.category,
      date: updates.date,
      updatedAt: now,
    });

    if (existing.productId) {
      const product = await db.products.get(existing.productId);
      if (product) {
        const effectiveDays = getEffectiveUsageDays(product, toISODate());
        await db.products.update(existing.productId, {
          name: cleanName,
          category: updates.category,
          price: updates.amount,
          costPerDay: effectiveDays > 0 ? updates.amount / effectiveDays : undefined,
          updatedAt: now,
        });
      }
    }
  });

  scheduleBackgroundSync();
}

export async function markExpenseRepaid(expenseId: number): Promise<void> {
  await db.expenses.update(expenseId, { reimbursed: true, updatedAt: Date.now() });
  scheduleBackgroundSync();
}

export async function deleteExpenseWithSnapshot(
  expenseId: number
): Promise<DeletedExpenseSnapshot | null> {
  let snapshot: DeletedExpenseSnapshot | null = null;

  await db.transaction('rw', db.expenses, db.products, db.productEvents, async () => {
    const existing = await db.expenses.get(expenseId);
    if (!existing) return;

    snapshot = { expense: existing, events: [] };
    await db.expenses.delete(expenseId);

    if (existing.productId) {
      const remaining = await db.expenses.where('productId').equals(existing.productId).count();
      if (remaining === 0) {
        const product = await db.products.get(existing.productId);
        const events = await db.productEvents
          .where('productId')
          .equals(existing.productId)
          .toArray();
        snapshot.product = product;
        snapshot.events = events;
        await db.productEvents.where('productId').equals(existing.productId).delete();
        await db.products.delete(existing.productId);
      }
    }
  });

  const snap = snapshot as DeletedExpenseSnapshot | null;
  if (snap) {
    await queueRemoteDelete('expenses', snap.expense.syncId);
    if (snap.product) {
      await queueRemoteDelete('products', snap.product.syncId);
    }
    for (const ev of snap.events) {
      await queueRemoteDelete('product_events', ev.syncId);
    }
    scheduleBackgroundSync();
  }

  return snap;
}

export async function restoreDeletedExpense(snapshot: DeletedExpenseSnapshot): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.expenses, db.products, db.productEvents, async () => {
    if (snapshot.product) {
      await db.products.put({ ...snapshot.product, updatedAt: now });
    }
    if (snapshot.events.length > 0) {
      await db.productEvents.bulkPut(snapshot.events.map((ev) => ({ ...ev, updatedAt: now })));
    }
    await db.expenses.put({ ...snapshot.expense, updatedAt: now });
  });
  scheduleBackgroundSync();
}

export async function startProduct(productId: number, startDate: string): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.products, db.productEvents, async () => {
    const product = await db.products.get(productId);
    if (!product) return;

    const days = diffDaysInclusive(startDate, toISODate());
    await db.products.update(productId, {
      status: 'active',
      startedDate: startDate,
      pausedDays: product.pausedDays ?? 0,
      lastPausedAt: undefined,
      costPerDay: product.price / days,
      updatedAt: now,
    });

    await db.productEvents.add({
      syncId: newSyncId(),
      productId,
      type: 'started',
      date: startDate,
      createdAt: now,
      updatedAt: now,
    });
  });

  scheduleBackgroundSync();
}

export async function pauseProduct(productId: number, pauseDate: string): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.products, db.productEvents, async () => {
    const product = await db.products.get(productId);
    if (!product || product.status !== 'active') return;

    await db.products.update(productId, {
      status: 'paused',
      lastPausedAt: pauseDate,
      updatedAt: now,
    });

    await db.productEvents.add({
      syncId: newSyncId(),
      productId,
      type: 'paused',
      date: pauseDate,
      createdAt: now,
      updatedAt: now,
    });
  });

  scheduleBackgroundSync();
}

export async function resumeProduct(productId: number, resumeDate: string): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.products, db.productEvents, async () => {
    const product = await db.products.get(productId);
    if (!product || product.status !== 'paused') return;

    let addedPaused = 0;
    if (product.lastPausedAt) {
      const s = parseISODate(product.lastPausedAt);
      const e = parseISODate(resumeDate);
      addedPaused = Math.max(
        0,
        Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24))
      );
    }

    const totalPaused = (product.pausedDays ?? 0) + addedPaused;
    const updatedProduct: Product = {
      ...product,
      status: 'active',
      pausedDays: totalPaused,
      lastPausedAt: undefined,
    };
    const effectiveDays = getEffectiveUsageDays(updatedProduct, toISODate());

    await db.products.update(productId, {
      status: 'active',
      pausedDays: totalPaused,
      lastPausedAt: undefined,
      costPerDay: product.price / effectiveDays,
      updatedAt: now,
    });

    await db.productEvents.add({
      syncId: newSyncId(),
      productId,
      type: 'resumed',
      date: resumeDate,
      note: addedPaused > 0 ? `Paused for ${addedPaused} day${addedPaused === 1 ? '' : 's'}` : undefined,
      createdAt: now,
      updatedAt: now,
    });
  });

  scheduleBackgroundSync();
}

export async function finishProduct(productId: number, finishedDate: string): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.products, db.productEvents, async () => {
    const product = await db.products.get(productId);
    if (!product) return;

    const startRef = product.startedDate || product.boughtDate;
    let totalPaused = product.pausedDays ?? 0;

    if (product.status === 'paused' && product.lastPausedAt) {
      const s = parseISODate(product.lastPausedAt);
      const e = parseISODate(finishedDate);
      totalPaused += Math.max(
        0,
        Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24))
      );
    }

    const rawDays = diffDaysInclusive(startRef, finishedDate);
    const totalDays = Math.max(1, rawDays - totalPaused);
    const costPerDay = product.price / totalDays;

    await db.products.update(productId, {
      status: 'finished',
      startedDate: product.startedDate || startRef,
      finishedDate,
      pausedDays: totalPaused,
      lastPausedAt: undefined,
      totalDays,
      costPerDay,
      updatedAt: now,
    });

    await db.productEvents.add({
      syncId: newSyncId(),
      productId,
      type: 'finished',
      date: finishedDate,
      note: `Lasted ${totalDays} day${totalDays === 1 ? '' : 's'}`,
      createdAt: now,
      updatedAt: now,
    });
  });

  scheduleBackgroundSync();
}

export async function addProductEvent(
  productId: number,
  type: ProductEventType,
  date: string,
  note?: string
): Promise<void> {
  if (type === 'paused') {
    await pauseProduct(productId, date);
    return;
  }
  if (type === 'resumed') {
    await resumeProduct(productId, date);
    return;
  }

  const now = Date.now();
  await db.transaction('rw', db.products, db.productEvents, async () => {
    const product = await db.products.get(productId);
    if (!product) return;

    await db.productEvents.add({
      syncId: newSyncId(),
      productId,
      type,
      date,
      note: note?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    });

    if (type === 'started' && product.status === 'unopened') {
      const days = diffDaysInclusive(date, toISODate());
      await db.products.update(productId, {
        status: 'active',
        startedDate: date,
        costPerDay: product.price / days,
        updatedAt: now,
      });
    } else if (type === 'finished' && product.status !== 'finished') {
      const startRef = product.startedDate || product.boughtDate;
      const totalDays = Math.max(1, diffDaysInclusive(startRef, date) - (product.pausedDays ?? 0));
      await db.products.update(productId, {
        status: 'finished',
        startedDate: startRef,
        finishedDate: date,
        totalDays,
        costPerDay: product.price / totalDays,
        updatedAt: now,
      });
    } else if (type === 'note' && note?.trim()) {
      await db.products.update(productId, {
        notes: note.trim(),
        updatedAt: now,
      });
    }
  });

  scheduleBackgroundSync();
}

export async function buyProductAgain(
  product: Product,
  startUsingToday: boolean
): Promise<void> {
  const today = toISODate();
  await addExpenseWithOptionalProduct({
    name: product.name,
    amount: product.price,
    category: product.category,
    date: today,
    trackLifespan: true,
    startUsingToday,
    quantity: product.quantity,
    unit: product.unit,
  });
}

export interface ProductSuggestion {
  name: string;
  category: Category;
  lastAmount: number;
  trackLifespan: boolean;
  count: number;
  lastQuantity?: number;
  lastUnit?: UnitType;
}

export function buildSuggestions(expenses: Expense[]): ProductSuggestion[] {
  const map = new Map<string, ProductSuggestion & { lastCreatedAt: number }>();

  for (const exp of expenses) {
    const key = exp.name.trim().toLowerCase();
    if (!key) continue;

    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        name: exp.name.trim(),
        category: exp.category,
        lastAmount: exp.amount,
        trackLifespan: exp.trackLifespan,
        count: 1,
        lastQuantity: exp.quantity,
        lastUnit: exp.unit,
        lastCreatedAt: exp.createdAt,
      });
    } else {
      existing.count += 1;
      if (exp.createdAt >= existing.lastCreatedAt) {
        existing.lastCreatedAt = exp.createdAt;
        existing.lastAmount = exp.amount;
        existing.category = exp.category;
        if (exp.quantity && exp.unit) {
          existing.lastQuantity = exp.quantity;
          existing.lastUnit = exp.unit;
        }
      }
      if (exp.trackLifespan) {
        existing.trackLifespan = true;
      }
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.count - a.count || b.lastCreatedAt - a.lastCreatedAt)
    .map(({ lastCreatedAt: _, ...rest }) => rest);
}
