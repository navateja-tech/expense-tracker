import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Moon, Plus, Sun, Timer, Trash2, Users } from 'lucide-react';
import { db } from '../db/database';
import {
  addExpenseWithOptionalProduct,
  buildSuggestions,
  deleteExpenseWithSnapshot,
  markExpenseRepaid,
  restoreDeletedExpense,
  updateExpense,
} from '../db/actions';
import type { Category, Expense, ThemeMode, UnitType } from '../types';
import { CATEGORY_COLORS, UNIT_TYPES } from '../utils/constants';
import { formatHeaderDate, toISODate } from '../utils/date';
import { formatINR, parseAmount } from '../utils/format';
import { compareWithLastPurchase } from '../utils/units';
import { CategorySelect } from '../components/CategorySelect';
import { EditExpenseModal } from '../components/EditExpenseModal';
import { PendingSplitsSheet } from '../components/PendingSplitsSheet';
import type { ToastOptions } from '../App';

interface HomeScreenProps {
  onToast: (message: string, opts?: ToastOptions | 'success' | 'info') => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export function HomeScreen({ onToast, theme, onToggleTheme }: HomeScreenProps) {
  const today = toISODate();
  const [name, setName] = useState('');
  const [priceRaw, setPriceRaw] = useState('');
  const [category, setCategory] = useState<Category>('Grooming');
  const [trackLifespan, setTrackLifespan] = useState(false);
  const [startUsingToday, setStartUsingToday] = useState(true);
  const [isReimbursable, setIsReimbursable] = useState(false);
  const [personName, setPersonName] = useState('');
  const [showQtyRow, setShowQtyRow] = useState(false);
  const [quantityRaw, setQuantityRaw] = useState('');
  const [unit, setUnit] = useState<UnitType>('g');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [splitsOpen, setSplitsOpen] = useState(false);
  const [autoToggledFor, setAutoToggledFor] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);

  const allExpenses = useLiveQuery(() => db.expenses.toArray(), []) ?? [];

  const todayExpenses = useMemo(() => {
    return allExpenses
      .filter((e) => e.date === today)
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [allExpenses, today]);

  // Personal Today total excludes unpaid reimbursable entries
  const todayPersonalTotal = useMemo(
    () =>
      todayExpenses
        .filter((e) => !(e.isReimbursable && !e.reimbursed))
        .reduce((sum, item) => sum + item.amount, 0),
    [todayExpenses]
  );

  const pendingSplits = useMemo(
    () =>
      allExpenses
        .filter((e) => e.isReimbursable && !e.reimbursed)
        .sort((a, b) => b.createdAt - a.createdAt),
    [allExpenses]
  );

  const pendingTotal = useMemo(
    () => pendingSplits.reduce((s, e) => s + e.amount, 0),
    [pendingSplits]
  );

  const suggestions = useMemo(() => buildSuggestions(allExpenses), [allExpenses]);

  const filteredSuggestions = useMemo(() => {
    const q = name.trim().toLowerCase();
    if (!q) return suggestions.slice(0, 5);
    return suggestions
      .filter((s) => s.name.toLowerCase().includes(q) && s.name.toLowerCase() !== q)
      .slice(0, 5);
  }, [name, suggestions]);

  const quickHint = useMemo(() => suggestions.slice(0, 3).map((s) => s.name), [suggestions]);

  const unitComparison = useMemo(() => {
    const price = parseAmount(priceRaw);
    const qty = parseAmount(quantityRaw);
    if (price <= 0 || qty <= 0) return null;
    return compareWithLastPurchase(name, price, qty, unit, allExpenses);
  }, [name, priceRaw, quantityRaw, unit, allExpenses]);

  const handleNameChange = (value: string) => {
    setName(value);
    const key = value.trim().toLowerCase();
    if (!key) {
      setAutoToggledFor(null);
      return;
    }

    const exactMatch = suggestions.find((s) => s.name.toLowerCase() === key);
    if (exactMatch && autoToggledFor !== key) {
      if (exactMatch.trackLifespan) setTrackLifespan(true);
      setCategory(exactMatch.category);
      if (exactMatch.lastQuantity && exactMatch.lastUnit && !quantityRaw) {
        setUnit(exactMatch.lastUnit);
      }
      setAutoToggledFor(key);
    }
  };

  const handlePickSuggestion = (suggestionName: string) => {
    const match = suggestions.find((s) => s.name === suggestionName);
    setName(suggestionName);
    setShowSuggestions(false);
    if (match) {
      setCategory(match.category);
      setPriceRaw(String(match.lastAmount));
      if (match.lastQuantity && match.lastUnit) {
        setUnit(match.lastUnit);
        setQuantityRaw(String(match.lastQuantity));
        setShowQtyRow(true);
      }
      if (match.trackLifespan) {
        setTrackLifespan(true);
        setAutoToggledFor(match.name.toLowerCase());
      } else {
        setTrackLifespan(false);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseAmount(priceRaw);
    const qty = showQtyRow ? parseAmount(quantityRaw) : 0;

    if (!name.trim()) {
      nameInputRef.current?.focus();
      onToast('Enter a product or expense name', 'info');
      return;
    }
    if (amount <= 0) {
      onToast('Enter a valid price greater than ₹0', 'info');
      return;
    }

    setSubmitting(true);
    try {
      await addExpenseWithOptionalProduct({
        name: name.trim(),
        amount,
        category,
        date: today,
        trackLifespan,
        startUsingToday,
        isReimbursable,
        personName: isReimbursable ? personName : undefined,
        quantity: qty > 0 ? qty : undefined,
        unit: qty > 0 ? unit : undefined,
      });

      const savedLabel = isReimbursable
        ? `Added split for ${personName.trim() || 'someone'}`
        : trackLifespan
          ? startUsingToday
            ? 'Expense added & tracking started'
            : 'Expense added to Unopened'
          : `Added ${formatINR(amount)}`;

      setName('');
      setPriceRaw('');
      setQuantityRaw('');
      setShowQtyRow(false);
      setTrackLifespan(false);
      setStartUsingToday(true);
      setIsReimbursable(false);
      setPersonName('');
      setAutoToggledFor(null);
      setShowSuggestions(false);
      onToast(savedLabel, 'success');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSoftDelete = async (id?: number) => {
    if (id === undefined) return;
    const snapshot = await deleteExpenseWithSnapshot(id);
    if (!snapshot) return;
    onToast(`Deleted ${snapshot.expense.name}`, {
      tone: 'info',
      actionLabel: 'Undo',
      durationMs: 5000,
      onAction: async () => {
        await restoreDeletedExpense(snapshot);
        onToast('Entry restored', 'success');
      },
    });
  };

  return (
    <div className="px-4 pt-safe">
      {/* Top Header */}
      <header className="flex items-center justify-between pt-4 pb-3 gap-2">
        <h1 className="text-[24px] font-bold tracking-tight text-[#F5F5F5] truncate">
          {formatHeaderDate(today)}
        </h1>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-[#141414] border border-[#262626] text-[13px] font-semibold text-[#F5F5F5] tabular">
            <span className="text-[#8A8A8A] font-medium">Today:</span>
            <span className="text-[#10B981]">{formatINR(todayPersonalTotal)}</span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            className="w-10 h-10 rounded-full bg-[#141414] border border-[#262626] flex items-center justify-center text-[#D4D4D4] hover:text-[#10B981] active:scale-95 transition-all"
          >
            {theme === 'dark' ? (
              <Sun size={17} strokeWidth={1.75} />
            ) : (
              <Moon size={17} strokeWidth={1.75} />
            )}
          </button>
        </div>
      </header>

      {/* Pending Splits Pill */}
      {pendingSplits.length > 0 && (
        <div className="mb-3">
          <button
            type="button"
            onClick={() => setSplitsOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F59E0B]/12 border border-[#F59E0B]/30 text-[#F59E0B] text-[12px] font-semibold tabular active:scale-95"
          >
            <Users size={13} strokeWidth={2} />
            <span>Split / Pending: {formatINR(pendingTotal)}</span>
          </button>
        </div>
      )}

      {/* Quick-Entry Card */}
      <section className="card-surface rounded-[24px] p-4 space-y-4">
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Product Name */}
          <div className="relative">
            <label
              htmlFor="expense-name"
              className="block text-[12px] font-medium text-[#8A8A8A] mb-1.5"
            >
              Product Name
            </label>
            <input
              ref={nameInputRef}
              id="expense-name"
              type="text"
              autoComplete="off"
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 160)}
              placeholder="e.g. Derma Co Sunscreen"
              className="w-full h-12 px-4 rounded-2xl bg-[#0A0A0A] border border-[#262626] text-[#F5F5F5] placeholder-[#525252] focus:outline-none focus:border-[#10B981] transition-colors"
            />

            {showSuggestions && filteredSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-[78px] z-20 rounded-2xl bg-[#1A1A1A] border border-[#2E2E2E] shadow-2xl shadow-black/60 overflow-hidden">
                {filteredSuggestions.map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handlePickSuggestion(s.name);
                    }}
                    className="w-full min-h-[44px] px-4 py-2 flex items-center justify-between text-left border-b border-[#262626] last:border-b-0 hover:bg-[#222222] active:bg-[#262626]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: CATEGORY_COLORS[s.category] }}
                      />
                      <span className="text-[14px] text-[#F5F5F5] truncate">{s.name}</span>
                      {s.trackLifespan && (
                        <Timer size={13} strokeWidth={2} className="text-[#10B981] shrink-0" />
                      )}
                    </div>
                    <span className="text-[13px] font-medium text-[#8A8A8A] tabular shrink-0 ml-2">
                      {formatINR(s.lastAmount)}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {quickHint.length > 0 && (
              <p className="mt-1.5 text-[11px] text-[#737373] truncate">
                Suggestions: {quickHint.join(', ')}
              </p>
            )}
          </div>

          {/* Price + Optional Quantity/Size */}
          <div>
            <label
              htmlFor="expense-price"
              className="block text-[12px] font-medium text-[#8A8A8A] mb-1.5"
            >
              Price
            </label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[19px] font-semibold text-[#8A8A8A]">
                ₹
              </span>
              <input
                id="expense-price"
                type="text"
                inputMode="decimal"
                value={priceRaw}
                onChange={(e) => setPriceRaw(e.target.value.replace(/[^0-9.]/g, ''))}
                placeholder="0"
                className="w-full h-14 pl-10 pr-4 rounded-2xl bg-[#0A0A0A] border border-[#262626] text-[22px] font-bold text-[#F5F5F5] placeholder-[#404040] tabular focus:outline-none focus:border-[#10B981] transition-colors"
              />
            </div>

            {!showQtyRow ? (
              <button
                type="button"
                onClick={() => setShowQtyRow(true)}
                className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-[#8A8A8A] hover:text-[#10B981] transition-colors"
              >
                <Plus size={13} strokeWidth={2.2} />
                <span>Add quantity / size</span>
              </button>
            ) : (
              <div className="mt-2.5 space-y-2 animate-slide-up">
                <div className="grid grid-cols-[1fr_96px] gap-2">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={quantityRaw}
                    onChange={(e) => setQuantityRaw(e.target.value.replace(/[^0-9.]/g, ''))}
                    placeholder="Quantity (e.g. 100)"
                    className="h-11 px-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[#F5F5F5] placeholder-[#525252] tabular focus:outline-none focus:border-[#10B981]"
                  />
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value as UnitType)}
                    aria-label="Unit"
                    className="h-11 px-2.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[#F5F5F5] font-medium focus:outline-none focus:border-[#10B981]"
                  >
                    {UNIT_TYPES.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                {unitComparison && (
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-semibold tabular ${
                        unitComparison.diffPercent === null || unitComparison.diffPercent === 0
                          ? 'bg-[#1A1A1A] text-[#A3A3A3]'
                          : unitComparison.isCheaper
                            ? 'bg-[#10B981]/15 text-[#10B981]'
                            : 'bg-[#F59E0B]/15 text-[#F59E0B]'
                      }`}
                    >
                      <span>{unitComparison.rateLabel}</span>
                      {unitComparison.diffPercent !== null && unitComparison.diffPercent > 0 && (
                        <span>
                          • {unitComparison.diffPercent}%{' '}
                          {unitComparison.isCheaper ? 'cheaper' : 'pricier'} than last time
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowQtyRow(false);
                        setQuantityRaw('');
                      }}
                      className="text-[11px] text-[#737373] hover:text-[#D4D4D4]"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Category Dropdown */}
          <div>
            <label
              htmlFor="expense-category"
              className="block text-[12px] font-medium text-[#8A8A8A] mb-1.5"
            >
              Category
            </label>
            <CategorySelect
              id="expense-category"
              value={category}
              onChange={setCategory}
            />
          </div>

          {/* Toggles Box: Track Lifespan + Paid for someone else */}
          <div className="rounded-2xl bg-[#0F0F0F] border border-[#262626] divide-y divide-[#262626] overflow-hidden">
            {/* Track Lifespan Toggle */}
            <div className="p-3.5">
              <div className="flex items-center justify-between min-h-[34px]">
                <div className="flex items-center gap-2">
                  <span className="text-[14px] font-medium text-[#F5F5F5]">
                    Track Lifespan?
                  </span>
                  {trackLifespan && autoToggledFor === name.trim().toLowerCase() && (
                    <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-[#10B981]/15 text-[#10B981]">
                      Auto
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={trackLifespan}
                  aria-label="Track Lifespan"
                  onClick={() => setTrackLifespan((prev) => !prev)}
                  className={`relative w-[48px] h-[28px] rounded-full transition-colors duration-200 ${
                    trackLifespan ? 'bg-[#10B981]' : 'bg-[#2C2C2E]'
                  }`}
                >
                  <span
                    className={`absolute top-[2px] left-[2px] w-6 h-6 rounded-full bg-white shadow transition-transform duration-200 ${
                      trackLifespan ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {trackLifespan && (
                <div className="mt-3 pt-3 border-t border-[#262626] flex items-center justify-between gap-2 animate-slide-up">
                  <span className="text-[13px] text-[#A3A3A3]">Start using today?</span>
                  <div className="inline-flex p-1 rounded-xl bg-[#1A1A1A] border border-[#262626]">
                    <button
                      type="button"
                      onClick={() => setStartUsingToday(true)}
                      className={`min-h-[32px] px-3 rounded-lg text-[13px] font-semibold transition-all ${
                        startUsingToday
                          ? 'bg-[#10B981] text-[#052E1E]'
                          : 'text-[#A3A3A3] hover:text-white'
                      }`}
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => setStartUsingToday(false)}
                      className={`min-h-[32px] px-3 rounded-lg text-[13px] font-semibold transition-all ${
                        !startUsingToday
                          ? 'bg-[#10B981] text-[#052E1E]'
                          : 'text-[#A3A3A3] hover:text-white'
                      }`}
                    >
                      Not yet
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Paid for someone else Toggle */}
            <div className="p-3.5">
              <div className="flex items-center justify-between min-h-[34px]">
                <span className="text-[14px] font-medium text-[#F5F5F5]">
                  Paid for someone else?
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isReimbursable}
                  aria-label="Paid for someone else"
                  onClick={() => setIsReimbursable((prev) => !prev)}
                  className={`relative w-[48px] h-[28px] rounded-full transition-colors duration-200 ${
                    isReimbursable ? 'bg-[#10B981]' : 'bg-[#2C2C2E]'
                  }`}
                >
                  <span
                    className={`absolute top-[2px] left-[2px] w-6 h-6 rounded-full bg-white shadow transition-transform duration-200 ${
                      isReimbursable ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {isReimbursable && (
                <div className="mt-2.5 animate-slide-up">
                  <input
                    type="text"
                    value={personName}
                    onChange={(e) => setPersonName(e.target.value)}
                    placeholder="Person name (e.g. Rohan)"
                    className="w-full h-10 px-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[14px] text-[#F5F5F5] placeholder-[#525252] focus:outline-none focus:border-[#10B981]"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Primary Submit Button */}
          <button
            type="submit"
            disabled={submitting}
            className="w-full h-[50px] rounded-2xl bg-[#10B981] hover:bg-[#059669] active:scale-[0.985] text-[#052E1E] font-bold text-[15px] tracking-tight transition-all disabled:opacity-50"
          >
            {submitting ? 'Saving...' : 'Add Expense'}
          </button>
        </form>
      </section>

      {/* Today's Entries */}
      <section className="mt-6 pb-4">
        <div className="flex items-center gap-2 mb-3 px-0.5">
          <h2 className="text-[16px] font-semibold text-[#F5F5F5]">Today&apos;s Entries</h2>
          <span className="inline-flex items-center justify-center min-w-[24px] h-[22px] px-2 rounded-full bg-[#1A1A1A] border border-[#262626] text-[12px] font-semibold text-[#A3A3A3] tabular">
            {todayExpenses.length}
          </span>
        </div>

        {todayExpenses.length === 0 ? (
          <div className="card-surface rounded-2xl p-6 text-center">
            <p className="text-[14px] text-[#737373]">No expenses logged today yet.</p>
            <p className="text-[12px] text-[#525252] mt-1">
              Add your first entry above in under 3 seconds.
            </p>
          </div>
        ) : (
          <div className="card-surface rounded-2xl overflow-hidden divide-y divide-[#262626]">
            {todayExpenses.map((item) => {
              const isPendingSplit = item.isReimbursable && !item.reimbursed;
              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setEditingExpense(item)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setEditingExpense(item);
                    }
                  }}
                  className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#1A1A1A] active:bg-[#202020] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: CATEGORY_COLORS[item.category] }}
                    />
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[15px] font-medium text-[#F5F5F5] truncate">
                        {item.name}
                      </span>
                      {item.trackLifespan && (
                        <Timer
                          size={14}
                          strokeWidth={2}
                          className="text-[#10B981] shrink-0"
                          aria-label="Lifespan tracked"
                        />
                      )}
                      {isPendingSplit && (
                        <span className="px-1.5 py-0.5 rounded bg-[#1A1A1A] border border-[#262626] text-[10px] font-semibold text-[#A3A3A3] shrink-0">
                          Split
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-[15px] font-bold tabular ${
                        isPendingSplit ? 'text-[#8A8A8A]' : 'text-[#F5F5F5]'
                      }`}
                    >
                      {formatINR(item.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSoftDelete(item.id);
                      }}
                      aria-label={`Delete ${item.name}`}
                      className="w-8 h-8 flex items-center justify-center rounded-lg text-[#525252] hover:text-[#EF4444] hover:bg-[#261414] transition-colors"
                    >
                      <Trash2 size={15} strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <EditExpenseModal
        expense={editingExpense}
        onClose={() => setEditingExpense(null)}
        onSave={async (id, updates) => {
          await updateExpense(id, updates);
          onToast('Expense updated', 'success');
        }}
        onDelete={async (id) => {
          await handleSoftDelete(id);
        }}
      />

      <PendingSplitsSheet
        open={splitsOpen}
        onClose={() => setSplitsOpen(false)}
        items={pendingSplits}
        onMarkRepaid={async (id) => {
          await markExpenseRepaid(id);
          onToast('Marked as repaid', 'success');
        }}
      />
    </div>
  );
}
