import { useMemo, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import {
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  MessageSquareText,
  X,
} from 'lucide-react';
import type { Category, Expense, PeriodMode } from '../types';
import { CATEGORY_COLORS } from '../utils/constants';
import { formatShortDate, toISODate } from '../utils/date';
import { formatINR } from '../utils/format';

interface CategorySplitItem {
  category: Category;
  value: number;
  percent: number;
  color: string;
}

interface ShareSummarySheetProps {
  open: boolean;
  onClose: () => void;
  periodMode: PeriodMode;
  periodLabel: string;
  selectedCategory: Category | 'All';
  totalSpent: number;
  avgPerDay: number;
  monthlyBudget: number;
  expenses: Expense[];
  categoryBreakdown: CategorySplitItem[];
  onToast: (message: string, tone?: 'success' | 'info') => void;
}

function escapeCSVField(value: string | number | boolean | undefined): string {
  if (value === undefined || value === null) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCSV(expenses: Expense[]): string {
  const headers = [
    'Date',
    'Item',
    'Category',
    'Amount (INR)',
    'Quantity',
    'Unit',
    'Tracked Lifespan',
    'Reimbursable',
    'Person',
    'Notes',
  ];
  const rows = expenses.map((e) =>
    [
      escapeCSVField(e.date),
      escapeCSVField(e.name),
      escapeCSVField(e.category),
      escapeCSVField(e.amount),
      escapeCSVField(e.quantity ?? ''),
      escapeCSVField(e.unit ?? ''),
      escapeCSVField(e.trackLifespan ? 'Yes' : 'No'),
      escapeCSVField(e.isReimbursable ? (e.reimbursed ? 'Repaid' : 'Pending') : 'No'),
      escapeCSVField(e.personName ?? ''),
      escapeCSVField(e.notes ?? ''),
    ].join(',')
  );
  return '\uFEFF' + [headers.join(','), ...rows].join('\n');
}

function buildBudgetLine(
  periodMode: PeriodMode,
  selectedCategory: Category | 'All',
  monthlyBudget: number,
  totalSpent: number
): string | null {
  if (periodMode !== 'month' || selectedCategory !== 'All' || monthlyBudget <= 0) {
    return null;
  }
  const diff = monthlyBudget - totalSpent;
  if (diff >= 0) {
    return `Within ${formatINR(monthlyBudget)} monthly budget (${formatINR(diff)} remaining)`;
  }
  return `${formatINR(Math.abs(diff))} over ${formatINR(monthlyBudget)} monthly budget`;
}

function buildPlainTextSummary(params: {
  periodLabel: string;
  selectedCategory: Category | 'All';
  totalSpent: number;
  avgPerDay: number;
  budgetLine: string | null;
  categoryBreakdown: CategorySplitItem[];
  expenses: Expense[];
  includeItemized: boolean;
}): string {
  const {
    periodLabel,
    selectedCategory,
    totalSpent,
    avgPerDay,
    budgetLine,
    categoryBreakdown,
    expenses,
    includeItemized,
  } = params;

  const lines: string[] = [];
  const titleSuffix = selectedCategory !== 'All' ? ` (${selectedCategory})` : '';
  lines.push(`*Expense Summary — ${periodLabel}${titleSuffix}*`);
  lines.push('');
  lines.push(`Total Spent: *${formatINR(totalSpent)}*`);
  lines.push(`Average: *${formatINR(avgPerDay)} / day*`);
  if (budgetLine) {
    lines.push(budgetLine);
  }

  if (categoryBreakdown.length > 0) {
    lines.push('');
    lines.push('*Category Breakdown*');
    for (const item of categoryBreakdown) {
      lines.push(`• ${item.category}: ${formatINR(item.value)} (${item.percent}%)`);
    }
  }

  if (includeItemized && expenses.length > 0) {
    lines.push('');
    lines.push('*Itemized Expenses*');
    const sorted = [...expenses].sort((a, b) =>
      a.date === b.date ? b.amount - a.amount : b.date.localeCompare(a.date)
    );
    for (const exp of sorted) {
      lines.push(`• ${formatShortDate(exp.date)} — ${exp.name} (${formatINR(exp.amount)})`);
    }
  }

  return lines.join('\n');
}

export function ShareSummarySheet({
  open,
  onClose,
  periodMode,
  periodLabel,
  selectedCategory,
  totalSpent,
  avgPerDay,
  monthlyBudget,
  expenses,
  categoryBreakdown,
  onToast,
}: ShareSummarySheetProps) {
  const [includeItemized, setIncludeItemized] = useState(false);
  const [exportingImage, setExportingImage] = useState(false);
  const [sharingText, setSharingText] = useState(false);
  const [copiedRecently, setCopiedRecently] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  const sortedExpenses = useMemo(() => {
    return [...expenses].sort((a, b) =>
      a.date === b.date ? b.createdAt - a.createdAt : b.date.localeCompare(a.date)
    );
  }, [expenses]);

  const effectiveBreakdown = useMemo(() => {
    if (selectedCategory === 'All') return categoryBreakdown;
    return categoryBreakdown
      .filter((item) => item.category === selectedCategory)
      .map((item) => ({ ...item, percent: 100 }));
  }, [categoryBreakdown, selectedCategory]);

  const budgetLine = useMemo(
    () => buildBudgetLine(periodMode, selectedCategory, monthlyBudget, totalSpent),
    [periodMode, selectedCategory, monthlyBudget, totalSpent]
  );

  const isOverBudget = monthlyBudget > 0 && totalSpent > monthlyBudget;

  const canShareFiles =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  if (!open) return null;

  const handleShareImage = async () => {
    if (!cardRef.current) return;
    setExportingImage(true);
    try {
      const dataUrl = await toPng(cardRef.current, {
        cacheBust: true,
        pixelRatio: 2.5,
        backgroundColor: '#0E0E0F',
      });

      const response = await fetch(dataUrl);
      const blob = await response.blob();
      const safePeriod = periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const fileName = `trackly-summary-${safePeriod || toISODate()}.png`;
      const file = new File([blob], fileName, { type: 'image/png' });

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] }) &&
        typeof navigator.share === 'function'
      ) {
        await navigator.share({
          title: `Expense Summary — ${periodLabel}`,
          files: [file],
        });
        onToast('Summary image shared', 'success');
      } else {
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = fileName;
        link.click();
        onToast('PNG summary downloaded', 'success');
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      onToast('Could not generate image', 'info');
    } finally {
      setExportingImage(false);
    }
  };

  const handleShareText = async () => {
    setSharingText(true);
    const text = buildPlainTextSummary({
      periodLabel,
      selectedCategory,
      totalSpent,
      avgPerDay,
      budgetLine,
      categoryBreakdown: effectiveBreakdown,
      expenses: sortedExpenses,
      includeItemized,
    });

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: `Expense Summary — ${periodLabel}`,
          text,
        });
        onToast('Summary text shared', 'success');
      } else {
        await navigator.clipboard.writeText(text);
        setCopiedRecently(true);
        window.setTimeout(() => setCopiedRecently(false), 2000);
        onToast('Summary copied to clipboard', 'success');
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      try {
        await navigator.clipboard.writeText(text);
        setCopiedRecently(true);
        window.setTimeout(() => setCopiedRecently(false), 2000);
        onToast('Summary copied to clipboard', 'success');
      } catch {
        onToast('Could not share summary text', 'info');
      }
    } finally {
      setSharingText(false);
    }
  };

  const handleExportCSV = () => {
    const csv = buildCSV(sortedExpenses);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const safePeriod = periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const a = document.createElement('a');
    a.href = url;
    a.download = `expense-summary-${safePeriod || toISODate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('CSV exported for Numbers / Excel', 'success');
  };

  const formattedPeriodSubtitle =
    periodMode === 'week'
      ? `${periodLabel}, ${new Date().getFullYear()}`
      : periodLabel;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Share Expense Summary"
        className="w-full max-w-[430px] max-h-[90dvh] flex flex-col rounded-t-[28px] bg-[#141414] border-t border-x border-[#262626] animate-slide-up overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-3 pb-3 border-b border-[#262626] shrink-0">
          <div className="w-10 h-1 bg-[#333333] rounded-full mx-auto mb-3" />
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[17px] font-semibold text-[#F5F5F5]">Share Summary</h2>
              <p className="text-[12px] text-[#8A8A8A] capitalize">
                {periodMode}ly report • {formattedPeriodSubtitle}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close share sheet"
              className="w-10 h-10 -mr-2 flex items-center justify-center rounded-full text-[#8A8A8A] hover:text-white active:bg-[#262626]"
            >
              <X size={20} strokeWidth={1.75} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          <div
            ref={cardRef}
            className="rounded-[22px] bg-[#0E0E0F] border border-[#262626] p-5 text-[#F5F5F5]"
          >
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#222222]">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#10B981]">
                  Expense Summary
                </p>
                <h3 className="text-[18px] font-bold text-[#F5F5F5] mt-1">
                  {formattedPeriodSubtitle}
                  {selectedCategory !== 'All' ? ` • ${selectedCategory}` : ''}
                </h3>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#1A1A1A] border border-[#262626] text-[11px] font-medium text-[#A3A3A3] capitalize shrink-0">
                {periodMode}
              </span>
            </div>

            <div className="py-4 border-b border-[#222222]">
              <p className="text-[12px] text-[#8A8A8A]">Total Spent</p>
              <div className="flex items-baseline justify-between gap-2 mt-1">
                <p className="text-[32px] font-bold tracking-tight text-[#F5F5F5] tabular leading-none">
                  {formatINR(totalSpent)}
                </p>
                <span className="text-[13px] font-medium text-[#A3A3A3] tabular">
                  Avg {formatINR(avgPerDay)}/day
                </span>
              </div>
              {budgetLine && (
                <div
                  className={`mt-3 inline-flex items-center px-3 py-1 rounded-full text-[11.5px] font-semibold tabular ${
                    isOverBudget
                      ? 'bg-[#EF4444]/15 text-[#EF4444]'
                      : 'bg-[#10B981]/15 text-[#10B981]'
                  }`}
                >
                  {budgetLine}
                </div>
              )}
            </div>

            <div className="pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373] mb-3">
                Category Breakdown
              </p>

              {effectiveBreakdown.length === 0 ? (
                <p className="text-[13px] text-[#737373] py-2">
                  No expenses recorded for this period.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {effectiveBreakdown.map((item) => (
                    <div key={item.category} className="space-y-1">
                      <div className="flex items-center justify-between text-[13px]">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="font-medium text-[#E5E5E5] truncate">
                            {item.category}
                          </span>
                          <span className="text-[12px] text-[#737373] tabular">
                            {item.percent}%
                          </span>
                        </div>
                        <span className="font-semibold text-[#F5F5F5] tabular shrink-0">
                          {formatINR(item.value)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#1C1C1E] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(item.percent, item.value > 0 ? 4 : 0)}%`,
                            backgroundColor: item.color,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {includeItemized && sortedExpenses.length > 0 && (
              <div className="pt-4 mt-4 border-t border-[#222222]">
                <div className="flex items-center justify-between mb-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
                    Itemized List
                  </p>
                  <span className="text-[11px] text-[#737373] tabular">
                    {sortedExpenses.length} {sortedExpenses.length === 1 ? 'entry' : 'entries'}
                  </span>
                </div>

                <div className="divide-y divide-[#1E1E1E]">
                  {sortedExpenses.map((exp) => (
                    <div
                      key={exp.id ?? `${exp.date}-${exp.name}-${exp.createdAt}`}
                      className="py-2 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: CATEGORY_COLORS[exp.category] }}
                        />
                        <div className="min-w-0">
                          <p className="text-[12.5px] font-medium text-[#E5E5E5] truncate">
                            {exp.name}
                          </p>
                          <p className="text-[10.5px] text-[#737373] tabular">
                            {formatShortDate(exp.date)}
                          </p>
                        </div>
                      </div>
                      <span className="text-[12.5px] font-semibold text-[#F5F5F5] tabular shrink-0">
                        {formatINR(exp.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="px-4 pt-3 pb-6 pb-safe border-t border-[#262626] bg-[#141414] space-y-2.5 shrink-0">
          <div className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[#0F0F0F] border border-[#262626]">
            <span className="text-[14px] font-medium text-[#F5F5F5]">
              Include itemized list
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={includeItemized}
              aria-label="Include itemized list"
              onClick={() => setIncludeItemized((prev) => !prev)}
              className={`relative w-[48px] h-[28px] rounded-full transition-colors duration-200 ${
                includeItemized ? 'bg-[#10B981]' : 'bg-[#2C2C2E]'
              }`}
            >
              <span
                className={`absolute top-[2px] left-[2px] w-6 h-6 rounded-full bg-white shadow transition-transform duration-200 ${
                  includeItemized ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <button
            type="button"
            onClick={handleShareImage}
            disabled={exportingImage}
            className="w-full min-h-[48px] px-3 rounded-2xl bg-[#10B981] hover:bg-[#059669] active:scale-[0.98] text-[#052E1E] font-semibold text-[14.5px] flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            {canShareFiles ? (
              <ImageIcon size={17} strokeWidth={2} />
            ) : (
              <Download size={17} strokeWidth={2} />
            )}
            <span>{exportingImage ? 'Rendering...' : 'Share as Image'}</span>
          </button>

          <button
            type="button"
            onClick={handleShareText}
            disabled={sharingText}
            className="w-full min-h-[44px] px-3 rounded-2xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E30] active:scale-[0.98] text-[#F5F5F5] font-semibold text-[14px] flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            {copiedRecently ? (
              <Check size={16} strokeWidth={2} className="text-[#10B981]" />
            ) : canShareFiles ? (
              <MessageSquareText size={16} strokeWidth={1.9} />
            ) : (
              <Copy size={16} strokeWidth={1.9} />
            )}
            <span>{copiedRecently ? 'Copied' : 'Share / Copy Text'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="w-full min-h-[38px] rounded-xl text-[12.5px] font-medium text-[#A3A3A3] hover:text-[#10B981] flex items-center justify-center gap-1.5 transition-colors"
          >
            <FileSpreadsheet size={15} strokeWidth={1.75} />
            <span>Export CSV (Numbers / Excel)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
