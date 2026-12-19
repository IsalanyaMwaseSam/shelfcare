import React, { useMemo, useState } from 'react';
import { Camera, Download, Plus, Receipt, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { saveExpenseOffline } from '../db/localDb';
import { syncEngine } from '../sync/syncEngine';
import { DataTable, type Column } from '../components/DataTable';
import { Modal } from '../components/Modal';
import { RecordScannerModal } from '../components/RecordScannerModal';
import { EXPENSE_CATEGORIES, type Expense } from '../types';
import { exportToCsv, formatMoney, formatShortDate } from '../utils/format';

interface ExpensesPageProps {
  expenses: Expense[];
}

export function ExpensesPage({ expenses }: ExpensesPageProps) {
  const { user, pharmacy } = useAuth();
  const currency = pharmacy?.currency || 'UGX';
  const paymentMethods = pharmacy?.paymentMethods?.length ? pharmacy.paymentMethods : ['Cash', 'MTN MoMo', 'Airtel Money', 'Card'];

  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('All');

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Rent');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState(paymentMethods[0]);
  const [vendor, setVendor] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [incurredDate, setIncurredDate] = useState(new Date().toISOString().slice(0, 10));

  const activeExpenses = useMemo(
    () => expenses.filter((e) => !e.deletedAt).sort((a, b) => b.incurredAt.localeCompare(a.incurredAt)),
    [expenses]
  );

  const filtered = useMemo(() => {
    if (categoryFilter === 'All') return activeExpenses;
    return activeExpenses.filter((e) => e.category === categoryFilter);
  }, [activeExpenses, categoryFilter]);

  const summary = useMemo(() => {
    const now = new Date();
    const thisMonth = activeExpenses
      .filter((e) => {
        const d = new Date(e.incurredAt);
        return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
      })
      .reduce((acc, e) => acc + e.amount, 0);

    const thisYear = activeExpenses
      .filter((e) => new Date(e.incurredAt).getFullYear() === now.getFullYear())
      .reduce((acc, e) => acc + e.amount, 0);

    const byCat = new Map<string, number>();
    for (const e of activeExpenses) {
      byCat.set(e.category, (byCat.get(e.category) || 0) + e.amount);
    }
    const topCategory = Array.from(byCat.entries()).sort((a, b) => b[1] - a[1])[0];

    return { thisMonth, thisYear, topCategory };
  }, [activeExpenses]);

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pharmacy || !user) return;
    const now = new Date().toISOString();

    const record: Expense = {
      id: crypto.randomUUID(),
      pharmacyId: pharmacy.id,
      title: title.trim(),
      category,
      amount: Math.max(0, Number(amount) || 0),
      paymentMethod,
      vendor: vendor.trim(),
      reference: reference.trim(),
      notes: notes.trim(),
      incurredAt: new Date(`${incurredDate}T12:00:00`).toISOString(),
      recordedBy: user.fullName,
      updatedAt: now,
      deletedAt: null,
    };

    await saveExpenseOffline(record);
    void syncEngine.syncNow();
    setTitle('');
    setAmount('');
    setVendor('');
    setReference('');
    setNotes('');
    setModalOpen(false);
  };

  const handleDelete = async (expense: Expense) => {
    const now = new Date().toISOString();
    await saveExpenseOffline({ ...expense, deletedAt: now, updatedAt: now });
    void syncEngine.syncNow();
  };

  const columns: Column<Expense>[] = [
    {
      key: 'incurredAt',
      header: 'Date',
      sortValue: (e) => e.incurredAt,
      render: (e) => <span className="text-xs text-[#5B6561]">{formatShortDate(e.incurredAt)}</span>,
    },
    {
      key: 'title',
      header: 'Expense',
      sortValue: (e) => e.title.toLowerCase(),
      render: (e) => (
        <div>
          <p className="text-xs sm:text-sm font-semibold text-[#11181C]">{e.title}</p>
          {e.vendor && <p className="text-[11px] text-[#5B6561]">{e.vendor}</p>}
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      sortValue: (e) => e.category,
      render: (e) => (
        <span className="inline-flex px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#F1F3F2] text-[#3B4440]">
          {e.category}
        </span>
      ),
    },
    {
      key: 'paymentMethod',
      header: 'Paid Via',
      render: (e) => <span className="text-xs text-[#5B6561]">{e.paymentMethod}</span>,
    },
    {
      key: 'reference',
      header: 'Reference',
      render: (e) => <span className="font-mono-num text-xs text-[#5B6561]">{e.reference || '—'}</span>,
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      sortValue: (e) => e.amount,
      render: (e) => (
        <span className="font-mono-num text-xs font-semibold text-rose-700">{formatMoney(e.amount, currency)}</span>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (e) => (
        <button
          type="button"
          onClick={() => void handleDelete(e)}
          className="p-1.5 rounded-md text-[#7D8883] hover:text-rose-700 hover:bg-rose-50"
          title="Remove expense"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      ),
    },
  ];

  const handleExport = () => {
    exportToCsv(
      `shelfcare-expenses-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Title', 'Category', 'Vendor', 'Payment Method', 'Reference', 'Amount', 'Notes'],
      filtered.map((e) => [
        formatShortDate(e.incurredAt),
        e.title,
        e.category,
        e.vendor,
        e.paymentMethod,
        e.reference,
        e.amount,
        e.notes,
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#11181C] tracking-tight">Expenses</h2>
          <p className="text-sm text-[#5B6561]">Keep track of rent, utilities, staff wages, restocking, and day-to-day shop costs.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-brand-soft text-brand border border-brand/25 hover:opacity-90"
          >
            <Camera className="w-3.5 h-3.5" />
            Scan Written Records
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-white border border-[#E4E7E5] hover:bg-[#F7F8F7]"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-brand transition-colors"
          >
            <Plus className="w-4 h-4" />
            Record Expense
          </button>
        </div>
      </div>

      {importNotice && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
          {importNotice}
        </div>
      )}

      {/* Expense KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E4E7E5] rounded-xl p-5">
          <span className="text-xs font-medium text-[#5B6561]">This Month</span>
          <p className="text-2xl font-bold font-mono-num text-[#11181C] mt-1.5">
            {formatMoney(summary.thisMonth, currency)}
          </p>
        </div>
        <div className="bg-white border border-[#E4E7E5] rounded-xl p-5">
          <span className="text-xs font-medium text-[#5B6561]">Year to Date</span>
          <p className="text-2xl font-bold font-mono-num text-[#11181C] mt-1.5">
            {formatMoney(summary.thisYear, currency)}
          </p>
        </div>
        <div className="bg-white border border-[#E4E7E5] rounded-xl p-5">
          <span className="text-xs font-medium text-[#5B6561]">Highest Expense Category</span>
          <p className="text-lg font-bold text-[#11181C] mt-1.5">
            {summary.topCategory ? summary.topCategory[0] : '—'}
          </p>
          {summary.topCategory && (
            <p className="text-xs font-mono-num text-[#5B6561]">{formatMoney(summary.topCategory[1], currency)}</p>
          )}
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {['All', ...EXPENSE_CATEGORIES].map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border transition-colors ${
              categoryFilter === cat
                ? 'bg-brand-soft border-brand text-brand'
                : 'bg-white border-[#E4E7E5] text-[#5B6561] hover:text-[#11181C]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        rowKey={(e) => e.id}
        searchPlaceholder="Search expense title, vendor, or reference..."
        searchFilter={(e, q) =>
          e.title.toLowerCase().includes(q) ||
          e.vendor.toLowerCase().includes(q) ||
          e.reference.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q)
        }
        emptyTitle="No expenses recorded"
        emptyDescription="Add rent, utilities, or supplier costs so your net profit stays accurate."
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Shop Expense"
        subtitle="Saved offline immediately and synced when connected."
        maxWidth="md"
      >
        <form onSubmit={handleCreateExpense} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#3B4440] mb-1">Description *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Monthly shop rent, Electricity bill"
              className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Category *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Amount ({currency}) *</label>
              <input
                type="number"
                required
                min="0"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Date</label>
              <input
                type="date"
                value={incurredDate}
                onChange={(e) => setIncurredDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Paid Via</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              >
                {paymentMethods.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Paid To / Vendor</label>
              <input
                type="text"
                value={vendor}
                onChange={(e) => setVendor(e.target.value)}
                placeholder="Landlord, Utility, Supplier"
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Receipt / Ref No.</label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Optional reference"
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#3B4440] mb-1">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note..."
              className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium border border-[#E4E7E5] rounded-lg text-[#4B5551]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-brand rounded-lg"
            >
              <Receipt className="w-4 h-4" />
              Save Expense
            </button>
          </div>
        </form>
      </Modal>

      <RecordScannerModal
        open={importOpen}
        mode="expenses"
        onClose={() => setImportOpen(false)}
        onImported={(count) => {
          setImportNotice(`Imported ${count} expense${count === 1 ? '' : 's'} into your ledger.`);
          window.setTimeout(() => setImportNotice(null), 4000);
        }}
      />
    </div>
  );
}
