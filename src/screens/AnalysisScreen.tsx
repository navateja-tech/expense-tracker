import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Moon,
  Pencil,
  RefreshCw,
  Share2,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  clearAllData,
  db,
  exportDatabaseJSON,
  importDatabaseJSON,
  setSetting,
  validateBackupPayload,
} from '../db/database';
import { markExpenseRepaid } from '../db/actions';
import { syncNow, useSyncStatus } from '../db/sync';
import { hasSeededSampleFlag, setSeededSampleFlag } from '../db/seed';
import type { BackupPayload, Category, PeriodMode, ThemeMode } from '../types';
import {
  CATEGORIES,
  CATEGORY_COLORS,
  CATEGORY_SHORT_LABELS,
} from '../utils/constants';
import {
  addDays,
  diffDaysInclusive,
  formatMonthYear,
  formatShortDate,
  formatWeekRange,
  getMonthBounds,
  getWeekBounds,
  getYearBounds,
  toISODate,
} from '../utils/date';
import { formatINR, parseAmount } from '../utils/format';
import { CategoryPills } from '../components/CategoryPills';
import { ShareSummarySheet } from '../components/ShareSummarySheet';
import { PendingSplitsSheet } from '../components/PendingSplitsSheet';
import type { ToastOptions } from '../App';

interface AnalysisScreenProps {
  onToast: (message: string, opts?: ToastOptions | 'success' | 'info') => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  userEmail: string | null;
  onOpenAuth: () => void;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function AnalysisScreen({
  onToast,
  theme,
  onToggleTheme,
  userEmail,
  onOpenAuth,
}: AnalysisScreenProps) {
  const syncStatus = useSyncStatus();
  const [periodMode, setPeriodMode] = useState<PeriodMode>('month');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [selectedCategory, setSelectedCategory] = useState<Category | 'All'>('All');
  const [shareOpen, setShareOpen] = useState(false);
  const [splitsOpen, setSplitsOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState('');
  const [pendingImport, setPendingImport] = useState<BackupPayload | null>(null);
  const [isSamplePresent, setIsSamplePresent] = useState<boolean>(() => hasSeededSampleFlag());
  const fileInputRef = useRef<HTMLInputElement>(null);

  const allExpenses = useLiveQuery(() => db.expenses.toArray(), []) ?? [];
  const budgetRow = useLiveQuery(() => db.settings.get('monthlyBudget'), []);
  const lastBackupRow = useLiveQuery(() => db.settings.get('lastBackupDate'), []);

  const monthlyBudget = typeof budgetRow?.value === 'number' ? budgetRow.value : 0;
  const lastBackupDate = typeof lastBackupRow?.value === 'string' ? lastBackupRow.value : null;

  const isBackupOverdue = useMemo(() => {
    if (!lastBackupDate) return true;
    const days = diffDaysInclusive(lastBackupDate, toISODate()) - 1;
    return days > 14;
  }, [lastBackupDate]);

  // Personal expenses exclude unpaid reimbursable entries
  const personalExpenses = useMemo(
    () => allExpenses.filter((e) => !(e.isReimbursable && !e.reimbursed)),
    [allExpenses]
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

  const bounds = useMemo(() => {
    if (periodMode === 'week') {
      const { start, end } = getWeekBounds(anchorDate);
      return {
        start,
        end,
        label: formatWeekRange(start, end),
        shortLabel: 'This Week',
        divisor: 7,
      };
    }
    if (periodMode === 'year') {
      const { start, end } = getYearBounds(anchorDate);
      const isCurrentYear = anchorDate.getFullYear() === new Date().getFullYear();
      const dayOfYear = Math.max(
        1,
        Math.ceil(
          (Date.now() - new Date(anchorDate.getFullYear(), 0, 1).getTime()) /
            (1000 * 60 * 60 * 24)
        )
      );
      return {
        start,
        end,
        label: String(anchorDate.getFullYear()),
        shortLabel: String(anchorDate.getFullYear()),
        divisor: isCurrentYear ? Math.min(365, dayOfYear) : 365,
      };
    }
    const { start, end, daysInMonth } = getMonthBounds(anchorDate);
    const now = new Date();
    const isCurrentMonth =
      now.getFullYear() === anchorDate.getFullYear() &&
      now.getMonth() === anchorDate.getMonth();
    return {
      start,
      end,
      label: formatMonthYear(anchorDate, 'long'),
      shortLabel: anchorDate.toLocaleDateString('en-US', { month: 'long' }),
      divisor: isCurrentMonth ? Math.max(1, now.getDate()) : daysInMonth,
      daysRemaining: isCurrentMonth ? Math.max(1, daysInMonth - now.getDate() + 1) : 0,
    };
  }, [periodMode, anchorDate]);

  const shiftPeriod = (dir: -1 | 1) => {
    setAnchorDate((prev) => {
      const next = new Date(prev);
      if (periodMode === 'week') next.setDate(prev.getDate() + dir * 7);
      else if (periodMode === 'month') next.setMonth(prev.getMonth() + dir);
      else next.setFullYear(prev.getFullYear() + dir);
      return next;
    });
  };

  const periodExpenses = useMemo(() => {
    return personalExpenses.filter((e) => e.date >= bounds.start && e.date <= bounds.end);
  }, [personalExpenses, bounds]);

  const filteredExpenses = useMemo(() => {
    if (selectedCategory === 'All') return periodExpenses;
    return periodExpenses.filter((e) => e.category === selectedCategory);
  }, [periodExpenses, selectedCategory]);

  const totalSpent = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + e.amount, 0),
    [filteredExpenses]
  );

  const periodGrandTotal = useMemo(
    () => periodExpenses.reduce((s, e) => s + e.amount, 0),
    [periodExpenses]
  );

  const avgPerDay = useMemo(() => totalSpent / Math.max(1, bounds.divisor), [totalSpent, bounds]);

  const budgetStats = useMemo(() => {
    if (periodMode !== 'month' || monthlyBudget <= 0) return null;
    const ratio = (periodGrandTotal / monthlyBudget) * 100;
    const remaining = monthlyBudget - periodGrandTotal;
    const daysLeft = bounds.daysRemaining ?? 0;
    const safePerDay = daysLeft > 0 && remaining > 0 ? remaining / daysLeft : 0;
    const color = ratio >= 100 ? '#EF4444' : ratio >= 80 ? '#F59E0B' : '#10B981';
    return {
      pct: Math.min(100, Math.max(0, ratio)),
      remaining,
      daysLeft,
      safePerDay,
      color,
    };
  }, [periodMode, monthlyBudget, periodGrandTotal, bounds.daysRemaining]);

  const categoryBreakdown = useMemo(() => {
    const totals = new Map<Category, number>();
    for (const c of CATEGORIES) totals.set(c, 0);
    for (const e of periodExpenses) {
      totals.set(e.category, (totals.get(e.category) ?? 0) + e.amount);
    }
    return CATEGORIES.map((category) => {
      const value = totals.get(category) ?? 0;
      return {
        category,
        shortLabel: CATEGORY_SHORT_LABELS[category],
        value,
        percent: periodGrandTotal > 0 ? Math.round((value / periodGrandTotal) * 100) : 0,
        color: CATEGORY_COLORS[category],
      };
    })
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [periodExpenses, periodGrandTotal]);

  const barData = useMemo(() => {
    if (periodMode === 'week') {
      const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      return labels.map((label, i) => {
        const d = addDays(bounds.start, i);
        const total = filteredExpenses
          .filter((e) => e.date === d)
          .reduce((s, e) => s + e.amount, 0);
        return { label, tooltipLabel: formatShortDate(d), total, isToday: d === toISODate() };
      });
    }

    if (periodMode === 'year') {
      const y = anchorDate.getFullYear();
      const nowMonth = new Date().getMonth();
      const isCurrentYear = y === new Date().getFullYear();
      return MONTH_NAMES.map((label, idx) => {
        const prefix = `${y}-${String(idx + 1).padStart(2, '0')}`;
        const total = filteredExpenses
          .filter((e) => e.date.startsWith(prefix))
          .reduce((s, e) => s + e.amount, 0);
        return {
          label,
          tooltipLabel: `${label} ${y}`,
          total,
          isToday: isCurrentYear && idx === nowMonth,
        };
      });
    }

    const { daysInMonth } = getMonthBounds(anchorDate);
    const y = anchorDate.getFullYear();
    const m = String(anchorDate.getMonth() + 1).padStart(2, '0');
    const todayISO = toISODate();
    const dailyTotals = new Map<string, number>();
    for (const e of filteredExpenses) {
      dailyTotals.set(e.date, (dailyTotals.get(e.date) ?? 0) + e.amount);
    }

    return Array.from({ length: daysInMonth }, (_, i) => {
      const dayNum = i + 1;
      const iso = `${y}-${m}-${String(dayNum).padStart(2, '0')}`;
      return {
        label: String(dayNum),
        tooltipLabel: formatShortDate(iso),
        total: dailyTotals.get(iso) ?? 0,
        isToday: iso === todayISO,
      };
    });
  }, [periodMode, bounds.start, anchorDate, filteredExpenses]);

  const maxBarValue = useMemo(() => Math.max(0, ...barData.map((d) => d.total)), [barData]);

  const topSpends = useMemo(() => {
    return [...filteredExpenses].sort((a, b) => b.amount - a.amount).slice(0, 6);
  }, [filteredExpenses]);

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = parseAmount(budgetDraft);
    await setSetting('monthlyBudget', value > 0 ? value : 0);
    setEditingBudget(false);
    onToast(value > 0 ? `Monthly budget set to ${formatINR(value)}` : 'Budget cleared', 'success');
  };

  const handleExport = async () => {
    const payload = await exportDatabaseJSON();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `expense-tracker-backup-${toISODate()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('Backup JSON exported', 'success');
  };

  const handleSelectImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = validateBackupPayload(JSON.parse(text));
      setPendingImport(parsed);
    } catch {
      onToast('Invalid backup JSON file', 'info');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const confirmImport = async (mode: 'merge' | 'replace') => {
    if (!pendingImport) return;
    try {
      await importDatabaseJSON(pendingImport, mode);
      setSeededSampleFlag(false);
      setIsSamplePresent(false);
      setPendingImport(null);
      onToast(
        mode === 'merge' ? 'Backup merged safely' : 'Backup restored (replaced)',
        'success'
      );
    } catch {
      onToast('Import failed — existing data preserved', 'info');
    }
  };

  const handleClearSample = async () => {
    if (!window.confirm('Clear all local data on this device?')) return;
    await clearAllData();
    setSeededSampleFlag(false);
    setIsSamplePresent(false);
    onToast('All local data cleared', 'info');
  };

  return (
    <div className="px-4 pt-safe pb-6">
      {/* Sticky top controls */}
      <div className="sticky top-0 z-30 -mx-4 px-4 pt-3 pb-3 bg-[#0A0A0A]/90 backdrop-blur-md border-b border-[#1A1A1A] space-y-3">
        <div className="flex items-center gap-2">
          <div className="flex-1 grid grid-cols-3 p-1 rounded-2xl bg-[#141414] border border-[#262626]">
            {(['week', 'month', 'year'] as PeriodMode[]).map((mode) => {
              const active = periodMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPeriodMode(mode)}
                  className={`min-h-[38px] rounded-xl text-[13px] font-semibold capitalize transition-all ${
                    active ? 'bg-[#262626] text-[#F5F5F5] shadow-sm' : 'text-[#8A8A8A]'
                  }`}
                >
                  {mode}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShareOpen(true)}
            aria-label="Share summary"
            title="Share summary"
            className="w-[46px] h-[46px] shrink-0 rounded-2xl bg-[#141414] border border-[#262626] flex items-center justify-center text-[#D4D4D4] hover:text-[#10B981] active:scale-95 transition-all"
          >
            <Share2 size={18} strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="w-[46px] h-[46px] shrink-0 rounded-2xl bg-[#141414] border border-[#262626] flex items-center justify-center text-[#D4D4D4] hover:text-[#10B981] active:scale-95 transition-all"
          >
            {theme === 'dark' ? (
              <Sun size={18} strokeWidth={1.75} />
            ) : (
              <Moon size={18} strokeWidth={1.75} />
            )}
          </button>
        </div>

        {/* Period Navigator */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => shiftPeriod(-1)}
            aria-label="Previous period"
            className="w-10 h-10 rounded-xl bg-[#141414] border border-[#262626] flex items-center justify-center text-[#D4D4D4] active:scale-95"
          >
            <ChevronLeft size={18} strokeWidth={1.75} />
          </button>
          <span className="text-[16px] font-semibold text-[#F5F5F5] tabular">
            {bounds.label}
          </span>
          <button
            type="button"
            onClick={() => shiftPeriod(1)}
            aria-label="Next period"
            className="w-10 h-10 rounded-xl bg-[#141414] border border-[#262626] flex items-center justify-center text-[#D4D4D4] active:scale-95"
          >
            <ChevronRight size={18} strokeWidth={1.75} />
          </button>
        </div>

        <CategoryPills
          value={selectedCategory}
          onChange={setSelectedCategory}
          includeAll
        />
      </div>

      {/* Pending Splits Pill */}
      {pendingSplits.length > 0 && (
        <div className="mt-3">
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

      {/* Hero Summary Card + Budget Cap */}
      <section className="card-surface rounded-[24px] p-5 mt-3">
        <div className="flex items-center justify-between">
          <p className="text-[13px] font-medium text-[#8A8A8A]">
            Total Spent{selectedCategory !== 'All' ? ` • ${selectedCategory}` : ''}
          </p>
          {periodMode === 'month' && (
            <button
              type="button"
              onClick={() => {
                setBudgetDraft(monthlyBudget > 0 ? String(monthlyBudget) : '');
                setEditingBudget(true);
              }}
              aria-label="Edit monthly budget"
              className="w-8 h-8 -mr-1.5 rounded-full flex items-center justify-center text-[#8A8A8A] hover:text-[#10B981] hover:bg-[#1A1A1A]"
            >
              <Pencil size={15} strokeWidth={1.75} />
            </button>
          )}
        </div>

        <div className="flex items-baseline gap-2 mt-1 flex-wrap">
          <p className="text-[36px] font-bold tracking-tight text-[#F5F5F5] tabular leading-tight">
            {formatINR(totalSpent)}
          </p>
          {periodMode === 'month' && monthlyBudget > 0 && selectedCategory === 'All' && (
            <span className="text-[14px] text-[#8A8A8A] tabular">
              of {formatINR(monthlyBudget)}
            </span>
          )}
        </div>

        {budgetStats && selectedCategory === 'All' ? (
          <div className="mt-3 space-y-2">
            <div className="h-2 w-full rounded-full bg-[#1C1C1E] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${budgetStats.pct}%`, backgroundColor: budgetStats.color }}
              />
            </div>
            <p className="text-[12.5px] text-[#A3A3A3] tabular">
              {budgetStats.remaining >= 0 ? (
                <>
                  <strong className="text-[#F5F5F5]">
                    {formatINR(budgetStats.remaining)}
                  </strong>{' '}
                  left
                  {budgetStats.daysLeft > 0 && (
                    <>
                      {' '}
                      for {budgetStats.daysLeft} day{budgetStats.daysLeft === 1 ? '' : 's'} • Safe
                      spend:{' '}
                      <strong style={{ color: budgetStats.color }}>
                        {formatINR(budgetStats.safePerDay)}/day
                      </strong>
                    </>
                  )}
                </>
              ) : (
                <strong className="text-[#EF4444]">
                  {formatINR(Math.abs(budgetStats.remaining))} over budget
                </strong>
              )}
            </p>
          </div>
        ) : (
          <p className="text-[13px] text-[#8A8A8A] tabular mt-1">
            Avg <span className="text-[#D4D4D4] font-medium">{formatINR(avgPerDay)}</span> / day
          </p>
        )}
      </section>

      {/* Donut Chart Card */}
      <section className="card-surface rounded-[24px] p-5 mt-4">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-[16px] font-semibold text-[#F5F5F5]">Category Split</h2>
          <span className="text-[12px] text-[#8A8A8A] tabular">
            {categoryBreakdown.length}{' '}
            {categoryBreakdown.length === 1 ? 'category' : 'categories'}
          </span>
        </div>

        {categoryBreakdown.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-[#737373]">
            No spending recorded in this period.
          </div>
        ) : (
          <>
            <div className="relative h-[196px] w-full my-1">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categoryBreakdown}
                    dataKey="value"
                    nameKey="category"
                    cx="50%"
                    cy="50%"
                    innerRadius={62}
                    outerRadius={84}
                    paddingAngle={2.5}
                    stroke="none"
                    onClick={(entry) => {
                      const cat = entry.category as Category;
                      setSelectedCategory((prev) => (prev === cat ? 'All' : cat));
                    }}
                  >
                    {categoryBreakdown.map((entry) => {
                      const dimmed =
                        selectedCategory !== 'All' && selectedCategory !== entry.category;
                      return (
                        <Cell
                          key={entry.category}
                          fill={entry.color}
                          fillOpacity={dimmed ? 0.25 : 1}
                          className="cursor-pointer outline-none"
                        />
                      );
                    })}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>

              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-[11px] font-medium text-[#8A8A8A]">
                  {selectedCategory === 'All' ? 'Total' : selectedCategory}
                </span>
                <span className="text-[20px] font-bold text-[#F5F5F5] tabular">
                  {formatINR(selectedCategory === 'All' ? periodGrandTotal : totalSpent)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 mt-2">
              {categoryBreakdown.map((item) => {
                const isSelected = selectedCategory === item.category;
                return (
                  <button
                    key={item.category}
                    type="button"
                    onClick={() =>
                      setSelectedCategory((prev) =>
                        prev === item.category ? 'All' : item.category
                      )
                    }
                    className={`flex items-center gap-2 min-h-[38px] px-2.5 py-1.5 rounded-xl text-left border transition-all ${
                      isSelected
                        ? 'bg-[#1F1F1F] border-[#10B981]/60'
                        : 'bg-transparent border-transparent hover:bg-[#1A1A1A]'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-[12px] text-[#D4D4D4] truncate tabular">
                      {item.shortLabel} • {item.percent}% •{' '}
                      <strong className="text-[#F5F5F5]">{formatINR(item.value)}</strong>
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Bar Graph Card */}
      <section className="card-surface rounded-[24px] p-5 mt-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[16px] font-semibold text-[#F5F5F5]">Spending Over Time</h2>
          <span className="text-[12px] text-[#8A8A8A] capitalize">
            {periodMode === 'year' ? 'Monthly' : 'Daily'}
          </span>
        </div>

        <div className="h-[190px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={barData} margin={{ top: 8, right: 2, left: -24, bottom: 0 }}>
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#737373', fontSize: 10 }}
                interval={periodMode === 'month' ? 4 : 0}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#525252', fontSize: 10 }}
                tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`)}
              />
              <Tooltip
                cursor={{ fill: 'rgba(128,128,128,0.08)' }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const item = payload[0].payload as {
                    tooltipLabel: string;
                    total: number;
                  };
                  return (
                    <div className="px-3 py-1.5 rounded-lg bg-[#222222] border border-[#333333] shadow-lg text-[12px] text-[#F5F5F5] tabular">
                      <span className="text-[#A3A3A3]">{item.tooltipLabel}: </span>
                      <strong className="text-[#10B981]">{formatINR(item.total)}</strong>
                    </div>
                  );
                }}
              />
              <Bar dataKey="total" radius={[6, 6, 3, 3]} maxBarSize={24}>
                {barData.map((entry, idx) => {
                  const isPeak = maxBarValue > 0 && entry.total === maxBarValue;
                  return (
                    <Cell
                      key={idx}
                      fill={
                        isPeak || entry.isToday
                          ? '#10B981'
                          : entry.total > 0
                            ? theme === 'light'
                              ? '#CBD5E1'
                              : '#2D2D30'
                            : theme === 'light'
                              ? '#E2E8F0'
                              : '#1C1C1E'
                      }
                    />
                  );
                })}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Top Spends Card */}
      <section className="card-surface rounded-[24px] p-5 mt-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[16px] font-semibold text-[#F5F5F5]">Top Spends</h2>
          <span className="text-[12px] text-[#8A8A8A]">{bounds.shortLabel}</span>
        </div>

        {topSpends.length === 0 ? (
          <p className="text-[13px] text-[#737373] py-4 text-center">
            No expenses match this filter.
          </p>
        ) : (
          <div className="divide-y divide-[#262626]">
            {topSpends.map((item) => (
              <div
                key={item.id}
                className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: CATEGORY_COLORS[item.category] }}
                  />
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-[#F5F5F5] truncate">
                      {item.name}
                    </p>
                    <p className="text-[12px] text-[#737373]">
                      {item.category} • {formatShortDate(item.date)}
                    </p>
                  </div>
                </div>
                <span className="text-[15px] font-bold text-[#F5F5F5] tabular shrink-0">
                  {formatINR(item.amount)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Data Safety & Backup Footer */}
      <section className="mt-5 space-y-2.5">
        {/* Cloud Sync Status Pill */}
        <div className="card-surface rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenAuth}
            className="flex items-center gap-2 min-w-0 text-left flex-1"
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                syncStatus.state === 'synced'
                  ? 'bg-[#10B981]'
                  : syncStatus.state === 'syncing'
                    ? 'bg-[#3B82F6] animate-pulse'
                    : 'bg-[#F59E0B]'
              }`}
            />
            <span className="text-[12px] text-[#D4D4D4] truncate">
              {syncStatus.state === 'synced'
                ? 'Synced • All history saved'
                : syncStatus.state === 'syncing'
                  ? 'Syncing with cloud...'
                  : syncStatus.state === 'offline'
                    ? 'Offline • Will sync when online'
                    : syncStatus.state === 'unconfigured'
                      ? 'Local only • Add Supabase keys'
                      : syncStatus.state === 'error'
                        ? 'Sync error • Tap to check'
                        : 'Sign in to enable cloud sync'}
            </span>
          </button>

          {userEmail ? (
            <button
              type="button"
              onClick={async () => {
                await syncNow();
                onToast('Cloud sync complete', 'success');
              }}
              disabled={syncStatus.state === 'syncing'}
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#10B981] shrink-0 disabled:opacity-50"
            >
              <RefreshCw
                size={12}
                strokeWidth={2.2}
                className={syncStatus.state === 'syncing' ? 'animate-spin' : ''}
              />
              <span>Sync Now</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="text-[12px] font-semibold text-[#10B981] shrink-0"
            >
              {syncStatus.state === 'unconfigured' ? 'Setup' : 'Sign In'}
            </button>
          )}
        </div>

        <div className="card-surface rounded-2xl px-3.5 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck
              size={16}
              strokeWidth={1.75}
              className={isBackupOverdue ? 'text-[#F59E0B] shrink-0' : 'text-[#10B981] shrink-0'}
            />
            <span className="text-[12px] text-[#A3A3A3] truncate tabular">
              {lastBackupDate
                ? `Last backup: ${formatShortDate(lastBackupDate)}`
                : 'No backup yet'}
            </span>
            {isBackupOverdue && (
              <span className="w-2 h-2 rounded-full bg-[#F59E0B] shrink-0" />
            )}
          </div>
          {isBackupOverdue && (
            <button
              type="button"
              onClick={handleExport}
              className="text-[12px] font-semibold text-[#10B981] shrink-0"
            >
              Back up now
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            className="min-h-[46px] px-3 rounded-2xl bg-[#141414] border border-[#262626] flex items-center justify-center gap-2 text-[13px] font-medium text-[#D4D4D4] active:scale-[0.98]"
          >
            <Download size={16} strokeWidth={1.75} className="text-[#10B981]" />
            <span>Export JSON</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[46px] px-3 rounded-2xl bg-[#141414] border border-[#262626] flex items-center justify-center gap-2 text-[13px] font-medium text-[#D4D4D4] active:scale-[0.98]"
          >
            <Upload size={16} strokeWidth={1.75} className="text-[#3B82F6]" />
            <span>Import JSON</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleSelectImportFile}
            className="hidden"
          />
        </div>

        {(isSamplePresent || allExpenses.length > 0) && (
          <button
            type="button"
            onClick={handleClearSample}
            className="w-full min-h-[40px] rounded-xl text-[12px] font-medium text-[#737373] hover:text-[#EF4444] flex items-center justify-center gap-1.5 transition-colors"
          >
            <Trash2 size={14} strokeWidth={1.75} />
            <span>Clear All Local Data</span>
          </button>
        )}
      </section>

      {/* Edit Monthly Budget Modal */}
      {editingBudget && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm"
          onClick={() => setEditingBudget(false)}
        >
          <div
            className="w-full max-w-[430px] rounded-t-3xl bg-[#141414] border-t border-x border-[#262626] p-5 pb-8 animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-[#333333] rounded-full mx-auto mb-4" />
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[17px] font-semibold text-[#F5F5F5]">Monthly Budget Cap</h2>
              <button
                type="button"
                onClick={() => setEditingBudget(false)}
                className="w-9 h-9 -mr-2 rounded-full flex items-center justify-center text-[#8A8A8A]"
              >
                <X size={20} strokeWidth={1.75} />
              </button>
            </div>
            <form onSubmit={handleSaveBudget} className="space-y-4">
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[19px] font-semibold text-[#8A8A8A]">
                  ₹
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={budgetDraft}
                  onChange={(e) => setBudgetDraft(e.target.value.replace(/[^0-9.]/g, ''))}
                  placeholder="10000"
                  className="w-full h-14 pl-10 pr-4 rounded-2xl bg-[#0A0A0A] border border-[#262626] text-[22px] font-bold text-[#F5F5F5] tabular focus:outline-none focus:border-[#10B981]"
                  autoFocus
                />
              </div>
              <button
                type="submit"
                className="w-full h-12 rounded-2xl bg-[#10B981] text-[#052E1E] font-semibold text-[15px]"
              >
                Save Budget
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Safe JSON Import Confirmation Modal (Merge vs Replace) */}
      {pendingImport && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm"
          onClick={() => setPendingImport(null)}
        >
          <div
            className="w-full max-w-[430px] rounded-t-3xl bg-[#141414] border-t border-x border-[#262626] p-5 pb-8 space-y-4 animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-[#333333] rounded-full mx-auto" />
            <div>
              <h2 className="text-[17px] font-semibold text-[#F5F5F5]">Import Backup</h2>
              <p className="text-[13px] text-[#8A8A8A] mt-1 tabular">
                Found {pendingImport.expenses.length} expenses, {pendingImport.products.length}{' '}
                products, and {pendingImport.productEvents.length} events (schema v
                {pendingImport.version}).
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => confirmImport('merge')}
                className="h-12 rounded-2xl bg-[#10B981] text-[#052E1E] font-semibold text-[14px]"
              >
                Merge Safely
              </button>
              <button
                type="button"
                onClick={() => confirmImport('replace')}
                className="h-12 rounded-2xl bg-[#1F1212] border border-[#3F1D1D] text-[#EF4444] font-semibold text-[14px]"
              >
                Replace All
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPendingImport(null)}
              className="w-full h-10 text-[13px] text-[#8A8A8A]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <ShareSummarySheet
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        periodMode={periodMode}
        periodLabel={bounds.label}
        selectedCategory={selectedCategory}
        totalSpent={totalSpent}
        avgPerDay={avgPerDay}
        monthlyBudget={monthlyBudget}
        expenses={filteredExpenses}
        categoryBreakdown={categoryBreakdown}
        onToast={onToast}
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
