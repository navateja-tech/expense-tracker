import { db, setSetting } from './database';
import { addDays, diffDaysInclusive, toISODate } from '../utils/date';
import type { Category, UnitType } from '../types';

const SEED_FLAG_KEY = 'trackly_seeded_v1';

export function hasSeededSampleFlag(): boolean {
  try {
    return localStorage.getItem(SEED_FLAG_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setSeededSampleFlag(value: boolean): void {
  try {
    if (value) {
      localStorage.setItem(SEED_FLAG_KEY, 'true');
    } else {
      localStorage.removeItem(SEED_FLAG_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function seedSampleData(force = false): Promise<boolean> {
  if (!force) {
    const count = await db.expenses.count();
    if (count > 0) return false;
  }

  const today = toISODate();
  const baseTs = Date.now() - 1000 * 60 * 60 * 24 * 60;

  await db.transaction('rw', db.expenses, db.products, db.productEvents, db.settings, async () => {
    if (force) {
      await db.expenses.clear();
      await db.products.clear();
      await db.productEvents.clear();
      await db.settings.clear();
    }

    await setSetting('monthlyBudget', 10000);

    // Tracked Products
    const sunscreenBought = addDays(today, -20);
    const sunscreenStarted = addDays(today, -17);
    const sunscreenId = await db.products.add({
      name: 'Derma Co Sunscreen',
      category: 'Grooming',
      price: 549,
      status: 'active',
      boughtDate: sunscreenBought,
      startedDate: sunscreenStarted,
      pausedDays: 0,
      quantity: 100,
      unit: 'ml',
      costPerDay: 549 / diffDaysInclusive(sunscreenStarted, today),
    });

    const niacinamideBought = addDays(today, -14);
    const niacinamideStarted = addDays(today, -11);
    const niacinamideId = await db.products.add({
      name: 'Minimalist Niacinamide',
      category: 'Grooming',
      price: 599,
      status: 'active',
      boughtDate: niacinamideBought,
      startedDate: niacinamideStarted,
      pausedDays: 0,
      quantity: 30,
      unit: 'ml',
      costPerDay: 599 / diffDaysInclusive(niacinamideStarted, today),
    });

    const lipBalmId = await db.products.add({
      name: 'Lip Balm SPF 30',
      category: 'Grooming',
      price: 199,
      status: 'active',
      boughtDate: today,
      startedDate: today,
      pausedDays: 0,
      costPerDay: 199,
    });

    const creatineBought = addDays(today, -6);
    const creatineId = await db.products.add({
      name: 'Creapure Creatine',
      category: 'Gym',
      price: 999,
      status: 'unopened',
      boughtDate: creatineBought,
      pausedDays: 0,
      quantity: 250,
      unit: 'g',
      notes: 'Backup tub stored in pantry',
    });

    const cleanserBought = addDays(today, -48);
    const cleanserStarted = addDays(today, -45);
    const cleanserFinished = addDays(today, -4);
    const cleanserDays = diffDaysInclusive(cleanserStarted, cleanserFinished);
    const cleanserId = await db.products.add({
      name: 'CeraVe Foaming Cleanser',
      category: 'Grooming',
      price: 449,
      status: 'finished',
      boughtDate: cleanserBought,
      startedDate: cleanserStarted,
      finishedDate: cleanserFinished,
      pausedDays: 0,
      quantity: 88,
      unit: 'ml',
      totalDays: cleanserDays,
      costPerDay: 449 / cleanserDays,
    });

    // Previous finished cycle of Derma Co Sunscreen so Smart Reorder Alert works
    const prevSunscreenStart = addDays(today, -65);
    const prevSunscreenEnd = addDays(today, -45);
    await db.products.add({
      name: 'Derma Co Sunscreen',
      category: 'Grooming',
      price: 599,
      status: 'finished',
      boughtDate: addDays(today, -68),
      startedDate: prevSunscreenStart,
      finishedDate: prevSunscreenEnd,
      pausedDays: 0,
      quantity: 100,
      unit: 'ml',
      totalDays: diffDaysInclusive(prevSunscreenStart, prevSunscreenEnd),
      costPerDay: 599 / diffDaysInclusive(prevSunscreenStart, prevSunscreenEnd),
    });

    await db.productEvents.bulkAdd([
      { productId: sunscreenId, type: 'bought', date: sunscreenBought, note: 'Nykaa sale', createdAt: baseTs + 1 },
      { productId: sunscreenId, type: 'started', date: sunscreenStarted, createdAt: baseTs + 2 },
      { productId: niacinamideId, type: 'bought', date: niacinamideBought, createdAt: baseTs + 3 },
      { productId: niacinamideId, type: 'started', date: niacinamideStarted, note: 'Morning routine', createdAt: baseTs + 4 },
      { productId: lipBalmId, type: 'bought', date: today, createdAt: Date.now() - 3600000 },
      { productId: lipBalmId, type: 'started', date: today, createdAt: Date.now() - 3500000 },
      { productId: creatineId, type: 'bought', date: creatineBought, note: 'Waiting to finish old tub', createdAt: baseTs + 5 },
      { productId: cleanserId, type: 'bought', date: cleanserBought, createdAt: baseTs + 6 },
      { productId: cleanserId, type: 'started', date: cleanserStarted, createdAt: baseTs + 7 },
      {
        productId: cleanserId,
        type: 'finished',
        date: cleanserFinished,
        note: `Lasted ${cleanserDays} days`,
        createdAt: baseTs + 8,
      },
    ]);

    const rows: Array<{
      name: string;
      amount: number;
      category: Category;
      offsetDays: number;
      trackLifespan?: boolean;
      productId?: number;
      quantity?: number;
      unit?: UnitType;
      isReimbursable?: boolean;
      personName?: string;
    }> = [
      { name: 'Iced Americano', amount: 180, category: 'Food', offsetDays: 0 },
      { name: 'Lip Balm SPF 30', amount: 199, category: 'Grooming', offsetDays: 0, trackLifespan: true, productId: lipBalmId },
      { name: 'Metro & Auto Share', amount: 100, category: 'Travel', offsetDays: 0, isReimbursable: true, personName: 'Rohan' },
      { name: 'Healthy Protein Bowl', amount: 340, category: 'Food', offsetDays: -1 },
      { name: 'Uber Auto', amount: 165, category: 'Travel', offsetDays: -1 },
      { name: 'Oats & Almond Milk', amount: 420, category: 'Food', offsetDays: -2, quantity: 1, unit: 'kg' },
      { name: 'Cold Brew', amount: 220, category: 'Food', offsetDays: -3 },
      { name: 'Metro Card Top-up', amount: 300, category: 'Travel', offsetDays: -4 },
      { name: 'Creapure Creatine', amount: 999, category: 'Gym', offsetDays: -6, trackLifespan: true, productId: creatineId, quantity: 250, unit: 'g' },
      { name: 'Dinner at Burma Burma', amount: 1120, category: 'Food', offsetDays: -7 },
      { name: 'USB-C Braided Cable', amount: 649, category: 'Tech', offsetDays: -8 },
      { name: 'Greek Yogurt Pack', amount: 290, category: 'Food', offsetDays: -9, quantity: 400, unit: 'g' },
      { name: 'Cotton Oversized Tee', amount: 799, category: 'Clothing', offsetDays: -10 },
      { name: 'Sony WH-1000XM5 Ear Pads', amount: 1183, category: 'Tech', offsetDays: -12 },
      { name: 'Minimalist Niacinamide', amount: 599, category: 'Grooming', offsetDays: -14, trackLifespan: true, productId: niacinamideId, quantity: 30, unit: 'ml' },
      { name: 'Monthly Gym Membership', amount: 1500, category: 'Gym', offsetDays: -16 },
      { name: 'Weekend Brunch', amount: 780, category: 'Food', offsetDays: -18 },
      { name: 'Derma Co Sunscreen', amount: 549, category: 'Grooming', offsetDays: -20, trackLifespan: true, productId: sunscreenId, quantity: 100, unit: 'ml' },
      { name: 'CeraVe Foaming Cleanser', amount: 449, category: 'Grooming', offsetDays: -48, trackLifespan: true, productId: cleanserId, quantity: 88, unit: 'ml' },
      { name: 'Derma Co Sunscreen', amount: 599, category: 'Grooming', offsetDays: -68, quantity: 100, unit: 'ml' },
    ];

    const expenseRecords = rows.map((row, i) => ({
      name: row.name,
      amount: row.amount,
      category: row.category,
      date: addDays(today, row.offsetDays),
      trackLifespan: Boolean(row.trackLifespan),
      productId: row.productId,
      isReimbursable: Boolean(row.isReimbursable),
      reimbursed: false,
      personName: row.personName,
      quantity: row.quantity,
      unit: row.unit,
      createdAt: Date.now() - (rows.length - i) * 60000,
    }));

    await db.expenses.bulkAdd(expenseRecords);
  });

  setSeededSampleFlag(true);
  return true;
}
