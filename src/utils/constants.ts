import type { Category, ProductEventType, UnitType } from '../types';

export const CATEGORIES: Category[] = [
  'Food',
  'Grooming',
  'Clothing',
  'Gym',
  'Health',
  'Tech',
  'Travel',
  'Bills',
  'Entertainment',
  'Home',
  'Gifts',
  'Misc',
];

export const UNIT_TYPES: UnitType[] = ['g', 'kg', 'ml', 'L', 'pcs'];

export const CATEGORY_LABELS: Record<Category, string> = {
  Food: 'Food & Dining',
  Grooming: 'Grooming & Skincare',
  Clothing: 'Clothing & Apparel',
  Gym: 'Gym & Fitness',
  Health: 'Health & Medical',
  Tech: 'Tech & Gadgets',
  Travel: 'Travel & Commute',
  Bills: 'Bills & Subscriptions',
  Entertainment: 'Entertainment',
  Home: 'Home & Essentials',
  Gifts: 'Gifts & Events',
  Misc: 'Misc',
};

export const CATEGORY_SHORT_LABELS: Record<Category, string> = {
  Food: 'Food',
  Grooming: 'Groom',
  Clothing: 'Clothes',
  Gym: 'Gym',
  Health: 'Health',
  Tech: 'Tech',
  Travel: 'Travel',
  Bills: 'Bills',
  Entertainment: 'Fun',
  Home: 'Home',
  Gifts: 'Gifts',
  Misc: 'Misc',
};

export const CATEGORY_COLORS: Record<Category, string> = {
  Food: '#10B981',          // Emerald
  Grooming: '#3B82F6',      // Blue
  Clothing: '#F43F5E',      // Rose
  Gym: '#F59E0B',           // Amber
  Health: '#14B8A6',        // Teal
  Tech: '#8B5CF6',          // Violet
  Travel: '#EC4899',        // Pink
  Bills: '#6366F1',         // Indigo
  Entertainment: '#FB923C', // Orange
  Home: '#A3E635',          // Lime
  Gifts: '#E879F9',         // Fuchsia
  Misc: '#71717A',          // Zinc
};

export const EVENT_COLORS: Record<ProductEventType, string> = {
  bought: '#3B82F6',
  started: '#10B981',
  paused: '#71717A',
  resumed: '#10B981',
  finished: '#F59E0B',
  note: '#A1A1AA',
};

export const EVENT_LABELS: Record<ProductEventType, string> = {
  bought: 'Bought',
  started: 'Started',
  paused: 'Paused',
  resumed: 'Resumed',
  finished: 'Finished',
  note: 'Note',
};
