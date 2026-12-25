export type Category =
  | 'Food'
  | 'Grooming'
  | 'Clothing'
  | 'Gym'
  | 'Health'
  | 'Tech'
  | 'Travel'
  | 'Bills'
  | 'Entertainment'
  | 'Home'
  | 'Gifts'
  | 'Misc';

export type UnitType = 'g' | 'kg' | 'ml' | 'L' | 'pcs';

export type ProductStatus = 'unopened' | 'active' | 'paused' | 'finished';

export type ProductEventType =
  | 'bought'
  | 'started'
  | 'paused'
  | 'resumed'
  | 'finished'
  | 'note';

export type PeriodMode = 'week' | 'month' | 'year';

export type TabId = 'home' | 'analysis' | 'calendar';

export type ThemeMode = 'dark' | 'light';

export interface Expense {
  id?: number;
  name: string;
  amount: number;
  category: Category;
  date: string; // YYYY-MM-DD
  trackLifespan: boolean;
  productId?: number;
  createdAt: number;
  isReimbursable?: boolean;
  reimbursed?: boolean;
  personName?: string;
  quantity?: number;
  unit?: UnitType;
  notes?: string;
  syncId?: string;
  updatedAt?: number;
}

export interface Product {
  id?: number;
  name: string;
  category: Category;
  price: number;
  status: ProductStatus;
  boughtDate: string; // YYYY-MM-DD
  startedDate?: string; // YYYY-MM-DD
  finishedDate?: string; // YYYY-MM-DD
  totalDays?: number;
  costPerDay?: number;
  notes?: string;
  pausedDays?: number;
  lastPausedAt?: string; // YYYY-MM-DD
  quantity?: number;
  unit?: UnitType;
  syncId?: string;
  updatedAt?: number;
}

export interface ProductEvent {
  id?: number;
  productId: number;
  type: ProductEventType;
  date: string; // YYYY-MM-DD
  note?: string;
  createdAt: number;
  syncId?: string;
  updatedAt?: number;
}

export interface SettingRecord {
  key: string;
  value: unknown;
  updatedAt?: number;
}

export interface BackupPayload {
  version: number;
  exportedAt: string;
  expenses: Expense[];
  products: Product[];
  productEvents: ProductEvent[];
  settings?: SettingRecord[];
}
