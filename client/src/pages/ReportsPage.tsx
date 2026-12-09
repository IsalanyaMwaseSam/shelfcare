import React, { useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Download, Printer, Share2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import type { Expense, Sale } from '../types';
import {
  computeMonthlyBreakdown,
  computeQuarterlyBreakdown,
  computeTopProducts,
  computeYearlyBreakdown,
} from '../utils/analytics';
import { printOrShareReport } from '../utils/exportHelper';
import { exportToCsv, formatMoney } from '../utils/format';

interface ReportsPageProps {
  sales: Sale[];
  expenses: Expense[];
}

type PeriodMode = 'monthly' | 'quarterly' | 'yearly';

export function ReportsPage({ sales, expenses }: ReportsPageProps) {
  const { pharmacy } = useAuth();
  const currency = pharmacy?.currency || 'UGX';
  const currentYear = new Date().getFullYear();

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear]);
    sales.forEach((s) => !s.deletedAt && years.add(new Date(s.soldAt).getFullYear()));
    expenses.forEach((e) => !e.deletedAt && years.add(new Date(e.incurredAt).getFullYear()));
    return Array.from(years).sort((a, b) => b - a);
  }, [sales, expenses, currentYear]);

  const [period, setPeriod] = useState<PeriodMode>('monthly');
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);

  const rows = useMemo(() => {
    if (period === 'monthly') return computeMonthlyBreakdown(sales, expenses, selectedYear);
    if (period === 'quarterly') return computeQuarterlyBreakdown(sales, expenses, selectedYear);
    return computeYearlyBreakdown(sales, expenses);
  }, [period, sales, expenses, selectedYear]);

  const totals = useMemo(() => {
    const revenue = rows.reduce((a, r) => a + r.revenue, 0);
    const cogs = rows.reduce((a, r) => a + r.cogs, 0);
    const grossProfit = rows.reduce((a, r) => a + r.grossProfit, 0);
    const totalExpenses = rows.reduce((a, r) => a + r.expenses, 0);
    const netProfit = rows.reduce((a, r) => a + r.netProfit, 0);
    const salesCount = rows.reduce((a, r) => a + r.salesCount, 0);
    const marginPct = revenue > 0 ? (netProfit / revenue) * 100 : 0;
    return { revenue, cogs, grossProfit, totalExpenses, netProfit, salesCount, marginPct };
  }, [rows]);

  const topProducts = useMemo(
    () => computeTopProducts(sales, period === 'yearly' ? undefined : selectedYear).slice(0, 8),
    [sales, period, selectedYear]
  );

  const chartData = useMemo(
    () =>
      rows.map((r) => ({
        name: period === 'monthly' ? r.label.split(' ')[0] : r.label,
        Revenue: Math.round(r.revenue),
        Expenses: Math.round(r.expenses),
        'Net Profit': Math.round(r.netProfit),
      })),
    [rows, period]
  );

  const handleExportCsv = () => {
    void exportToCsv(
      `shelfcare-profit-${period}-${period === 'yearly' ? 'all' : selectedYear}.csv`,
      ['Period', 'Sales Count', 'Revenue', 'Cost of Goods', 'Gross Profit', 'Operating Expenses', 'Net Profit', 'Net Margin (%)'],
      rows.map((r) => [
        r.label,
        r.salesCount,
        r.revenue.toFixed(2),
        r.cogs.toFixed(2),
        r.grossProfit.toFixed(2),
        r.expenses.toFixed(2),
        r.netProfit.toFixed(2),
        r.marginPct.toFixed(1),
      ])
    );
  };

  const handlePrintOrShare = () => {
    const lines = [
      `${pharmacy?.name || 'ShelfCare'} — Profit & Loss (${period.toUpperCase()})`,
      `Total Sales: ${formatMoney(totals.revenue, currency)} (${totals.salesCount} receipts)`,
      `Cost of Stock Sold: ${formatMoney(totals.cogs, currency)}`,
      `Gross Profit: ${formatMoney(totals.grossProfit, currency)}`,
      `Operating Expenses: ${formatMoney(totals.totalExpenses, currency)}`,
      `Net Profit: ${formatMoney(totals.netProfit, currency)} (${totals.marginPct.toFixed(1)}%)`,
      '',
      ...rows
        .filter((r) => r.salesCount > 0 || r.expenses > 0)
        .map(
          (r) =>
            `${r.label}: Sales ${formatMoney(r.revenue, currency)} | Exp ${formatMoney(r.expenses, currency)} | Net ${formatMoney(r.netProfit, currency)}`
        ),
    ].join('\n');

    void printOrShareReport(
      `shelfcare-report-${period}-${period === 'yearly' ? 'all' : selectedYear}.txt`,
      lines
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-[#11181C] tracking-tight">Profit &amp; Loss Reports</h2>
          <p className="text-sm text-[#5B6561]">
            Clear monthly, quarterly, and yearly breakdown of sales, stock cost, expenses, and net profit.
          </p>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
          <div className="inline-flex p-1 rounded-xl bg-white border border-[#E4E7E5]">
            {(
              [
                { id: 'monthly', label: 'Monthly' },
                { id: 'quarterly', label: 'Quarterly' },
                { id: 'yearly', label: 'Yearly' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  period === p.id ? 'bg-brand text-white' : 'text-[#5B6561] hover:text-[#11181C]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {period !== 'yearly' && (
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="px-3 py-2 text-xs font-semibold font-mono-num bg-white border border-[#E4E7E5] rounded-xl focus:outline-none focus:border-brand"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-white border border-[#E4E7E5] hover:bg-[#F7F8F7]"
          >
            <Download className="w-3.5 h-3.5" />
            Excel / CSV
          </button>
          <button
            type="button"
            onClick={handlePrintOrShare}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-white border border-[#E4E7E5] hover:bg-[#F7F8F7]"
          >
            {Capacitor.isNativePlatform() ? <Share2 className="w-3.5 h-3.5" /> : <Printer className="w-3.5 h-3.5" />}
            {Capacitor.isNativePlatform() ? 'Share' : 'Print'}
          </button>
        </div>
      </div>

      {/* Print Header */}
      <div className="hidden print-only border-b border-[#E4E7E5] pb-4 mb-4">
        <h1 className="text-xl font-bold">{pharmacy?.name} — Profit &amp; Loss Statement</h1>
        <p className="text-xs text-[#5B6561]">
          {period.toUpperCase()} Report {period !== 'yearly' ? `(${selectedYear})` : '(All Years)'} · Currency: {currency}
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-white border border-[#E4E7E5] rounded-xl p-4">
          <span className="text-[11px] font-medium text-[#5B6561]">Total Sales</span>
          <p className="text-lg font-bold font-mono-num text-[#11181C] mt-1">
            {formatMoney(totals.revenue, currency)}
          </p>
          <p className="text-[11px] text-[#7D8883] mt-0.5">{totals.salesCount} transactions</p>
        </div>
        <div className="bg-white border border-[#E4E7E5] rounded-xl p-4">
          <span className="text-[11px] font-medium text-[#5B6561]">Cost of Stock Sold</span>
          <p className="text-lg font-bold font-mono-num text-[#11181C] mt-1">
            {formatMoney(totals.cogs, currency)}
          </p>
        </div>
        <div className="bg-white border border-[#E4E7E5] rounded-xl p-4">
          <span className="text-[11px] font-medium text-[#5B6561]">Gross Profit</span>
          <p className="text-lg font-bold font-mono-num text-[#11181C] mt-1">
            {formatMoney(totals.grossProfit, currency)}
          </p>
        </div>
        <div className="bg-white border border-[#E4E7E5] rounded-xl p-4">
          <span className="text-[11px] font-medium text-[#5B6561]">Operating Expenses</span>
          <p className="text-lg font-bold font-mono-num text-rose-700 mt-1">
            {formatMoney(totals.totalExpenses, currency)}
          </p>
        </div>
        <div className="bg-white border border-[#E4E7E5] rounded-xl p-4 col-span-2 lg:col-span-1">
          <span className="text-[11px] font-medium text-[#5B6561]">Net Profit</span>
          <p
            className={`text-lg font-bold font-mono-num mt-1 ${
              totals.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatMoney(totals.netProfit, currency)}
          </p>
          <p className="text-[11px] text-[#5B6561] font-mono-num mt-0.5">{totals.marginPct.toFixed(1)}% net margin</p>
        </div>
      </div>

      {/* Comparison Bar Chart */}
      <div className="bg-white border border-[#E4E7E5] rounded-xl p-5">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-[#11181C]">
            {period === 'monthly'
              ? `Monthly Performance — ${selectedYear}`
              : period === 'quarterly'
              ? `Quarterly Performance — ${selectedYear}`
              : 'Year-over-Year Performance'}
          </h3>
          <p className="text-xs text-[#5B6561]">Revenue, operating expenses, and net profit side by side</p>
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#ECEFEE" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6C7672' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#6C7672' }} axisLine={false} tickLine={false} width={58} />
              <Tooltip
                formatter={(v: number) => formatMoney(v, currency)}
                contentStyle={{ borderRadius: 10, border: '1px solid #E4E7E5', fontSize: 12 }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Revenue" fill="#0F6E5D" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Expenses" fill="#D97706" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Net Profit" fill="#2563EB" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Sleek P&L Table */}
      <div className="bg-white border border-[#E4E7E5] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#ECEFEE]">
          <h3 className="text-sm font-semibold text-[#11181C]">Profit &amp; Loss Breakdown</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#FAFBFA] border-b border-[#ECEFEE] text-[11px] uppercase tracking-wider text-[#5B6561]">
                <th className="px-5 py-2.5 font-semibold">Period</th>
                <th className="px-4 py-2.5 font-semibold text-right">Sales</th>
                <th className="px-4 py-2.5 font-semibold text-right">Revenue</th>
                <th className="px-4 py-2.5 font-semibold text-right">Cost of Goods</th>
                <th className="px-4 py-2.5 font-semibold text-right">Gross Profit</th>
                <th className="px-4 py-2.5 font-semibold text-right">Expenses</th>
                <th className="px-4 py-2.5 font-semibold text-right">Net Profit</th>
                <th className="px-5 py-2.5 font-semibold text-right">Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F2F1]">
              {rows.map((r) => (
                <tr key={r.key} className="hover:bg-[#FAFBFA]">
                  <td className="px-5 py-3 font-medium text-xs text-[#11181C]">{r.label}</td>
                  <td className="px-4 py-3 text-right font-mono-num text-xs text-[#5B6561]">{r.salesCount}</td>
                  <td className="px-4 py-3 text-right font-mono-num text-xs text-[#11181C]">
                    {formatMoney(r.revenue, currency)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num text-xs text-[#5B6561]">
                    {formatMoney(r.cogs, currency)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num text-xs text-[#11181C]">
                    {formatMoney(r.grossProfit, currency)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num text-xs text-rose-700">
                    {formatMoney(r.expenses, currency)}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-mono-num text-xs font-semibold ${
                      r.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {formatMoney(r.netProfit, currency)}
                  </td>
                  <td className="px-5 py-3 text-right font-mono-num text-xs text-[#5B6561]">
                    {r.revenue > 0 ? `${r.marginPct.toFixed(1)}%` : '—'}
                  </td>
                </tr>
              ))}
              <tr className="bg-[#F7F8F7] font-semibold border-t border-[#E4E7E5]">
                <td className="px-5 py-3 text-xs text-[#11181C]">Total</td>
                <td className="px-4 py-3 text-right font-mono-num text-xs text-[#11181C]">{totals.salesCount}</td>
                <td className="px-4 py-3 text-right font-mono-num text-xs text-[#11181C]">
                  {formatMoney(totals.revenue, currency)}
                </td>
                <td className="px-4 py-3 text-right font-mono-num text-xs text-[#5B6561]">
                  {formatMoney(totals.cogs, currency)}
                </td>
                <td className="px-4 py-3 text-right font-mono-num text-xs text-[#11181C]">
                  {formatMoney(totals.grossProfit, currency)}
                </td>
                <td className="px-4 py-3 text-right font-mono-num text-xs text-rose-700">
                  {formatMoney(totals.totalExpenses, currency)}
                </td>
                <td
                  className={`px-4 py-3 text-right font-mono-num text-xs ${
                    totals.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {formatMoney(totals.netProfit, currency)}
                </td>
                <td className="px-5 py-3 text-right font-mono-num text-xs text-[#11181C]">
                  {totals.marginPct.toFixed(1)}%
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Top Selling Products */}
      <div className="bg-white border border-[#E4E7E5] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#ECEFEE]">
          <h3 className="text-sm font-semibold text-[#11181C]">Top-Selling Products</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#FAFBFA] border-b border-[#ECEFEE] text-[11px] uppercase tracking-wider text-[#5B6561]">
                <th className="px-5 py-2.5 font-semibold">Product</th>
                <th className="px-4 py-2.5 font-semibold text-right">Units Sold</th>
                <th className="px-4 py-2.5 font-semibold text-right">Sales Revenue</th>
                <th className="px-5 py-2.5 font-semibold text-right">Gross Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F2F1]">
              {topProducts.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-8 text-center text-xs text-[#5B6561]">
                    No product sales recorded in this period.
                  </td>
                </tr>
              ) : (
                topProducts.map((tp) => (
                  <tr key={tp.productId} className="hover:bg-[#FAFBFA]">
                    <td className="px-5 py-3 text-xs font-semibold text-[#11181C]">{tp.productName}</td>
                    <td className="px-4 py-3 text-right font-mono-num text-xs text-[#5B6561]">{tp.unitsSold}</td>
                    <td className="px-4 py-3 text-right font-mono-num text-xs text-[#11181C]">
                      {formatMoney(tp.revenue, currency)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono-num text-xs font-semibold text-emerald-700">
                      {formatMoney(tp.profit, currency)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
