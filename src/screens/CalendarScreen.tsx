import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, Moon, Plus, RotateCcw, Sun } from 'lucide-react';
import { db } from '../db/database';
import {
  addProductEvent,
  buyProductAgain,
  finishProduct,
  pauseProduct,
  resumeProduct,
  startProduct,
} from '../db/actions';
import type { Product, ProductEventType, ProductStatus, ThemeMode } from '../types';
import { EVENT_COLORS, EVENT_LABELS } from '../utils/constants';
import { formatMonthYear, formatShortDate, toISODate } from '../utils/date';
import { formatCostPerDay } from '../utils/format';
import {
  formatQuantityBadge,
  formatUnitRate,
  getAverageLifespanMap,
  getEffectiveUsageDays,
  getPricePerBaseUnit,
} from '../utils/units';
import { LogEventModal } from '../components/LogEventModal';
import type { ToastOptions } from '../App';

interface CalendarScreenProps {
  onToast: (message: string, opts?: ToastOptions | 'success' | 'info') => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const STATUS_TABS: ProductStatus[] = ['active', 'unopened', 'paused', 'finished'];

export function CalendarScreen({ onToast, theme, onToggleTheme }: CalendarScreenProps) {
  const todayISO = toISODate();
  const [viewMonth, setViewMonth] = useState<Date>(() => new Date());
  const [selectedDate, setSelectedDate] = useState<string>(todayISO);
  const [statusFilter, setStatusFilter] = useState<ProductStatus>('active');

  const [modalOpen, setModalOpen] = useState(false);
  const [modalProductId, setModalProductId] = useState<number | undefined>(undefined);
  const [modalType, setModalType] = useState<ProductEventType>('note');
  const [modalTitle, setModalTitle] = useState('Log Event');

  const products = useLiveQuery(() => db.products.toArray(), []) ?? [];
  const productEvents = useLiveQuery(() => db.productEvents.toArray(), []) ?? [];

  const productById = useMemo(() => {
    const map = new Map<number, Product>();
    for (const p of products) {
      if (p.id !== undefined) map.set(p.id, p);
    }
    return map;
  }, [products]);

  const avgLifespanMap = useMemo(() => getAverageLifespanMap(products), [products]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, typeof productEvents>();
    for (const ev of productEvents) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [productEvents]);

  const selectedDateEvents = useMemo(() => {
    return (eventsByDate.get(selectedDate) ?? []).sort((a, b) => a.createdAt - b.createdAt);
  }, [eventsByDate, selectedDate]);

  const calendarCells = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstDayWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{ iso: string | null; day: number | null }> = [];
    for (let i = 0; i < firstDayWeekday; i++) cells.push({ iso: null, day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, day: d });
    }
    return cells;
  }, [viewMonth]);

  const filteredProducts = useMemo(() => {
    return products
      .filter((p) => p.status === statusFilter)
      .sort((a, b) => (b.id ?? 0) - (a.id ?? 0));
  }, [products, statusFilter]);

  const openLogModal = (opts: {
    title: string;
    productId?: number;
    type?: ProductEventType;
  }) => {
    setModalTitle(opts.title);
    setModalProductId(opts.productId);
    setModalType(opts.type ?? 'note');
    setModalOpen(true);
  };

  const shiftMonth = (dir: -1 | 1) => {
    setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + dir, 1));
  };

  return (
    <div className="px-4 pt-safe pb-6">
      {/* Top Header */}
      <header className="flex items-center justify-between pt-4 pb-4 gap-2">
        <h1 className="text-[22px] font-bold tracking-tight text-[#F5F5F5] truncate">
          Calendar &amp; Products
        </h1>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center gap-0.5 rounded-full bg-[#141414] border border-[#262626] p-1">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#A3A3A3] hover:text-white active:bg-[#262626]"
            >
              <ChevronLeft size={15} strokeWidth={1.75} />
            </button>
            <span className="text-[11.5px] font-semibold text-[#F5F5F5] tabular px-1">
              {formatMonthYear(viewMonth, 'short')}
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#A3A3A3] hover:text-white active:bg-[#262626]"
            >
              <ChevronRight size={15} strokeWidth={1.75} />
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="w-9 h-9 rounded-full bg-[#141414] border border-[#262626] flex items-center justify-center text-[#D4D4D4] hover:text-[#10B981] active:scale-95"
          >
            {theme === 'dark' ? (
              <Sun size={16} strokeWidth={1.75} />
            ) : (
              <Moon size={16} strokeWidth={1.75} />
            )}
          </button>
        </div>
      </header>

      {/* Monthly Calendar Card */}
      <section className="card-surface rounded-[24px] overflow-hidden">
        <div className="p-4">
          <div className="grid grid-cols-7 mb-2">
            {WEEKDAYS.map((d, i) => (
              <div key={i} className="text-center text-[11px] font-semibold text-[#737373] py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-y-1">
            {calendarCells.map((cell, idx) => {
              if (!cell.iso || cell.day === null) {
                return <div key={`empty-${idx}`} className="h-[44px]" />;
              }

              const dayEvents = eventsByDate.get(cell.iso) ?? [];
              const uniqueTypes = Array.from(
                new Set(
                  dayEvents
                    .map((e) => e.type)
                    .filter(
                      (t) =>
                        t === 'bought' ||
                        t === 'started' ||
                        t === 'paused' ||
                        t === 'resumed' ||
                        t === 'finished'
                    )
                )
              ).slice(0, 3);

              const isSelected = cell.iso === selectedDate;
              const isToday = cell.iso === todayISO;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedDate(cell.iso!)}
                  className={`h-[44px] w-full flex flex-col items-center justify-center rounded-full relative transition-all active:scale-95 ${
                    isSelected
                      ? 'bg-[#10B981] text-[#052E1E] font-bold'
                      : isToday
                        ? 'text-[#10B981] font-bold'
                        : 'text-[#E5E5E5] hover:bg-[#1E1E1E]'
                  }`}
                >
                  <span className="text-[13px] tabular leading-none">{cell.day}</span>
                  <div className="flex items-center gap-[3px] mt-1 h-[5px]">
                    {uniqueTypes.map((type) => (
                      <span
                        key={type}
                        className="w-[5px] h-[5px] rounded-full"
                        style={{
                          backgroundColor: isSelected ? '#052E1E' : EVENT_COLORS[type],
                        }}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Inline Selected Date Events Strip */}
        <div className="bg-[#101010] border-t border-[#262626] px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              {selectedDateEvents.length === 0 ? (
                <p className="text-[13px] text-[#737373] truncate">
                  {formatShortDate(selectedDate)}: No events logged
                </p>
              ) : (
                <div className="space-y-1.5">
                  {selectedDateEvents.map((ev) => {
                    const product = productById.get(ev.productId);
                    return (
                      <div key={ev.id} className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: EVENT_COLORS[ev.type] }}
                        />
                        <p className="text-[13px] text-[#E5E5E5] truncate">
                          <span className="text-[#8A8A8A]">{EVENT_LABELS[ev.type]}:</span>{' '}
                          <span className="font-medium">{product?.name || 'Product'}</span>
                          {ev.note ? <span className="text-[#737373]"> — {ev.note}</span> : null}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => openLogModal({ title: `Log Event • ${formatShortDate(selectedDate)}` })}
              className="shrink-0 inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-xl text-[12px] font-semibold text-[#10B981] hover:bg-[#10B981]/10 transition-colors"
            >
              <Plus size={14} strokeWidth={2.2} />
              <span>Log event</span>
            </button>
          </div>
        </div>
      </section>

      {/* 4-Tab Segmented Status Filter */}
      <section className="mt-5">
        <div className="grid grid-cols-4 p-1 rounded-2xl bg-[#141414] border border-[#262626]">
          {STATUS_TABS.map((status) => {
            const active = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`min-h-[38px] rounded-xl text-[12px] font-semibold capitalize transition-all ${
                  active ? 'bg-[#10B981] text-[#052E1E]' : 'text-[#8A8A8A]'
                }`}
              >
                {status}
              </button>
            );
          })}
        </div>
      </section>

      {/* Product Timeline Cards */}
      <section className="mt-4 space-y-3">
        {filteredProducts.length === 0 ? (
          <div className="card-surface rounded-2xl p-6 text-center">
            <p className="text-[14px] text-[#737373]">No {statusFilter} products yet.</p>
            <p className="text-[12px] text-[#525252] mt-1">
              Enable &ldquo;Track Lifespan?&rdquo; when adding an expense on Home.
            </p>
          </div>
        ) : (
          filteredProducts.map((product) => {
            const effectiveDays = getEffectiveUsageDays(product, todayISO);
            const costPerDay =
              effectiveDays > 0 ? product.price / effectiveDays : product.price;
            const qtyBadge = formatQuantityBadge(product.quantity, product.unit);
            const unitRateObj = getPricePerBaseUnit(
              product.price,
              product.quantity,
              product.unit
            );
            const unitRateLabel = unitRateObj
              ? formatUnitRate(unitRateObj.rate, unitRateObj.baseUnit)
              : null;

            // Smart reorder alert for active products within 5 days of historical avgDays
            const avgDays = avgLifespanMap.get(product.name.trim().toLowerCase());
            const daysUntilRunOut =
              product.status === 'active' && avgDays !== undefined ? avgDays - effectiveDays : null;
            const showReorderAlert =
              daysUntilRunOut !== null && daysUntilRunOut <= 5;

            return (
              <article
                key={product.id}
                className="card-surface rounded-[22px] p-4 space-y-3.5"
              >
                {/* Top Row */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <h3 className="text-[16px] font-semibold text-[#F5F5F5] truncate">
                        {product.name}
                      </h3>
                      {qtyBadge && product.status !== 'paused' && (
                        <span className="px-2 py-0.5 rounded-full bg-[#1A1A1A] border border-[#262626] text-[10.5px] font-semibold text-[#A3A3A3] tabular shrink-0">
                          {qtyBadge}
                        </span>
                      )}
                      {product.status === 'paused' && (
                        <span className="px-2 py-0.5 rounded-full bg-[#1A1A1A] border border-[#262626] text-[10.5px] font-semibold text-[#8A8A8A] shrink-0">
                          Paused
                        </span>
                      )}
                    </div>
                    <p className="text-[12px] text-[#8A8A8A] mt-0.5">
                      {product.category}
                      {product.status === 'finished' && product.finishedDate && (
                        <span className="text-[#F59E0B]">
                          {' '}
                          • Finished {formatShortDate(product.finishedDate)}
                        </span>
                      )}
                    </p>
                  </div>

                  {(product.status === 'active' || product.status === 'paused') && (
                    <div className="text-right shrink-0">
                      <p
                        className={`text-[15px] font-bold tabular leading-tight ${
                          product.status === 'paused' ? 'text-[#8A8A8A]' : 'text-[#F5F5F5]'
                        }`}
                      >
                        Day {effectiveDays}
                      </p>
                      <p className="text-[11px] font-medium text-[#10B981] tabular mt-0.5">
                        {formatCostPerDay(costPerDay)}
                        {unitRateLabel ? ` • ${unitRateLabel}` : ''}
                      </p>
                    </div>
                  )}

                  {product.status === 'unopened' && (
                    <span className="px-2.5 py-1 rounded-full bg-[#3B82F6]/15 text-[#60A5FA] text-[11px] font-semibold shrink-0">
                      Unopened
                    </span>
                  )}
                </div>

                {/* Smart Reorder Alert */}
                {showReorderAlert && (
                  <div className="inline-flex items-center px-3 py-1 rounded-full bg-[#F59E0B]/15 text-[#F59E0B] text-[11.5px] font-semibold tabular">
                    {daysUntilRunOut! > 0
                      ? `Usually runs out in ~${daysUntilRunOut} day${daysUntilRunOut === 1 ? '' : 's'}`
                      : 'Usually runs out around now'}
                  </div>
                )}

                {/* Middle Row: Horizontal Timeline */}
                <div className="flex items-start justify-between gap-1 pt-0.5">
                  <div className="flex flex-col items-center shrink-0 min-w-[70px]">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#3B82F6]" />
                    <span className="text-[10.5px] text-[#A3A3A3] mt-1.5 tabular whitespace-nowrap">
                      Bought {formatShortDate(product.boughtDate)}
                    </span>
                  </div>

                  <div className="flex-1 h-px bg-[#2E2E2E] mt-[5px]" />

                  <div className="flex flex-col items-center shrink-0 min-w-[70px]">
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        product.startedDate ? 'bg-[#10B981]' : 'bg-[#3A3A3A]'
                      }`}
                    />
                    <span className="text-[10.5px] text-[#A3A3A3] mt-1.5 tabular whitespace-nowrap">
                      {product.startedDate
                        ? `Started ${formatShortDate(product.startedDate)}`
                        : 'Not started'}
                    </span>
                  </div>

                  <div className="flex-1 h-px bg-[#2E2E2E] mt-[5px]" />

                  <div className="flex flex-col items-center shrink-0 min-w-[70px]">
                    {product.status === 'active' ? (
                      <span className="relative flex w-2.5 h-2.5 items-center justify-center">
                        <span className="pulse-ring absolute w-2.5 h-2.5 rounded-full bg-[#10B981]" />
                        <span className="relative w-2.5 h-2.5 rounded-full bg-[#10B981]" />
                      </span>
                    ) : product.status === 'paused' ? (
                      <span className="w-2.5 h-2.5 rounded-full bg-[#71717A]" />
                    ) : product.status === 'finished' ? (
                      <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" />
                    ) : (
                      <span className="w-2.5 h-2.5 rounded-full bg-[#3A3A3A]" />
                    )}
                    <span
                      className={`text-[10.5px] mt-1.5 tabular whitespace-nowrap font-medium ${
                        product.status === 'active'
                          ? 'text-[#10B981]'
                          : product.status === 'finished'
                            ? 'text-[#F59E0B]'
                            : 'text-[#8A8A8A]'
                      }`}
                    >
                      {product.status === 'active'
                        ? 'In Use'
                        : product.status === 'paused' && product.lastPausedAt
                          ? `Paused ${formatShortDate(product.lastPausedAt)}`
                          : product.status === 'finished' && product.finishedDate
                            ? `End ${formatShortDate(product.finishedDate)}`
                            : 'Waiting'}
                    </span>
                  </div>
                </div>

                {/* Bottom Action Row */}
                <div className="pt-3 border-t border-[#262626]">
                  {product.status === 'unopened' && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          if (product.id === undefined) return;
                          await startProduct(product.id, todayISO);
                          onToast(`Started ${product.name}`, 'success');
                        }}
                        className="min-h-[42px] rounded-xl border border-[#10B981]/50 bg-[#10B981]/10 text-[#10B981] text-[13px] font-semibold active:scale-[0.98]"
                      >
                        Start Today
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openLogModal({
                            title: 'Pick Start Date',
                            productId: product.id,
                            type: 'started',
                          })
                        }
                        className="min-h-[42px] rounded-xl border border-[#262626] text-[#D4D4D4] text-[13px] font-medium active:scale-[0.98]"
                      >
                        Pick Date
                      </button>
                    </div>
                  )}

                  {product.status === 'active' && (
                    <div className="grid grid-cols-3 divide-x divide-[#262626]">
                      <button
                        type="button"
                        onClick={async () => {
                          if (product.id === undefined) return;
                          await finishProduct(product.id, todayISO);
                          onToast(`Marked ${product.name} finished`, 'success');
                        }}
                        className="min-h-[38px] pr-1.5 text-[#10B981] text-[12.5px] font-semibold active:opacity-75"
                      >
                        Mark Finished
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (product.id === undefined) return;
                          await pauseProduct(product.id, todayISO);
                          onToast(`Paused ${product.name}`, 'info');
                        }}
                        className="min-h-[38px] px-1.5 text-[#A3A3A3] text-[12.5px] font-medium hover:text-white active:opacity-75"
                      >
                        Pause
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openLogModal({
                            title: `Add Note • ${product.name}`,
                            productId: product.id,
                            type: 'note',
                          })
                        }
                        className="min-h-[38px] pl-1.5 text-[#A3A3A3] text-[12.5px] font-medium hover:text-white active:opacity-75"
                      >
                        Note
                      </button>
                    </div>
                  )}

                  {product.status === 'paused' && (
                    <div className="grid grid-cols-2 divide-x divide-[#262626]">
                      <button
                        type="button"
                        onClick={async () => {
                          if (product.id === undefined) return;
                          await resumeProduct(product.id, todayISO);
                          onToast(`Resumed ${product.name}`, 'success');
                        }}
                        className="min-h-[38px] pr-2 text-[#10B981] text-[13px] font-semibold active:opacity-75"
                      >
                        Resume
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openLogModal({
                            title: `Add Note • ${product.name}`,
                            productId: product.id,
                            type: 'note',
                          })
                        }
                        className="min-h-[38px] pl-2 text-[#A3A3A3] text-[13px] font-medium hover:text-white active:opacity-75"
                      >
                        Note
                      </button>
                    </div>
                  )}

                  {product.status === 'finished' && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] text-[#A3A3A3] tabular">
                        Lasted <strong className="text-[#F5F5F5]">{effectiveDays} days</strong> •{' '}
                        <strong className="text-[#F59E0B]">{formatCostPerDay(costPerDay)}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await buyProductAgain(product, true);
                          onToast(`Rebought ${product.name} & started today`, 'success');
                        }}
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-[#10B981]/12 text-[#10B981] text-[12px] font-semibold active:scale-95"
                      >
                        <RotateCcw size={13} strokeWidth={2.2} />
                        <span>Buy Again</span>
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })
        )}
      </section>

      <LogEventModal
        open={modalOpen}
        products={products}
        defaultDate={selectedDate}
        defaultProductId={modalProductId}
        defaultType={modalType}
        title={modalTitle}
        onClose={() => setModalOpen(false)}
        onSubmit={async ({ productId, type, date, note }) => {
          await addProductEvent(productId, type, date, note);
          onToast('Event logged', 'success');
        }}
      />
    </div>
  );
}
