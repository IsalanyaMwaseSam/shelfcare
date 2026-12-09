import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  Package,
  Plus,
  Receipt,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import type { ActiveTab, Expense, Product, Sale } from '../types';
import { computeMonthlyBreakdown } from '../utils/analytics';
import { daysUntilExpiry, formatDateTime, formatMoney } from '../utils/format';

interface DashboardPageProps {
  products: Product[];
  sales: Sale[];
  expenses: Expense[];
  onNavigate: (tab: ActiveTab) => void;
}

export function DashboardPage({ products, sales, expenses, onNavigate }: DashboardPageProps) {
  const { pharmacy } = useAuth();
  const currency = pharmacy?.currency || 'UGX';
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const todayStr = now.toISOString().slice(0, 10);

  const stats = useMemo(() => {
    const activeSales = sales.filter((s) => !s.deletedAt);
    const activeExpenses = expenses.filter((e) => !e.deletedAt);
    const activeProducts = products.filter((p) => !p.deletedAt);

    const todaySales = activeSales.filter((s) => s.soldAt.slice(0, 10) === todayStr);
    const todayRevenue = todaySales.reduce((acc, s) => acc + s.total, 0);
    const todayGrossProfit = todaySales.reduce((acc, s) => acc + s.profit, 0);

    const monthSales = activeSales.filter((s) => {
      const d = new Date(s.soldAt);
      return d.getFullYear() === currentYear && d.getMonth() === currentMonth;
    });
    const monthExpenses = activeExpenses.filter((e) => {
      const d = new Date(e.incurredAt);
      return d.getFullYear() === currentYear && d.getMonth() === currentMonth;
    });

    const monthRevenue = monthSales.reduce((acc, s) => acc + s.total, 0);
    const monthGross = monthSales.reduce((acc, s) => acc + s.profit, 0);
    const monthExpenseTotal = monthExpenses.reduce((acc, e) => acc + e.amount, 0);
    const monthNetProfit = monthGross - monthExpenseTotal;

    const lowStock = activeProducts.filter((p) => p.quantity <= p.reorderLevel);
    const expiringSoon = activeProducts.filter((p) => {
      const days = daysUntilExpiry(p.expiryDate);
      return days !== null && days <= 60;
    });
    const stockValue = activeProducts.reduce((acc, p) => acc + p.costPrice * Math.max(0, p.quantity), 0);

    return {
      todayRevenue,
      todayGrossProfit,
      todayCount: todaySales.length,
      monthRevenue,
      monthExpenseTotal,
      monthNetProfit,
      lowStock,
      expiringSoon,
      stockValue,
      totalProducts: activeProducts.length,
      recentSales: [...activeSales].sort((a, b) => b.soldAt.localeCompare(a.soldAt)).slice(0, 6),
    };
  }, [sales, expenses, products, todayStr, currentYear, currentMonth]);

  const chartData = useMemo(() => {
    return computeMonthlyBreakdown(sales, expenses, currentYear).map((m) => ({
      name: m.label.split(' ')[0],
      Revenue: Math.round(m.revenue),
      'Net Profit': Math.round(m.netProfit),
    }));
  }, [sales, expenses, currentYear]);

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#11181C] tracking-tight">
            {pharmacy?.name || 'Pharmacy Overview'}
          </h2>
          <p className="text-sm text-[#5B6561] mt-0.5">
            {now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-brand transition-colors"
          >
            <Plus className="w-4 h-4" />
            Record Sale
          </button>
          <button
            type="button"
            onClick={() => onNavigate('expenses')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium bg-white border border-[#E4E7E5] text-[#11181C] hover:bg-[#F7F8F7] transition-colors"
          >
            <Receipt className="w-4 h-4 text-[#5B6561]" />
            Log Expense
          </button>
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium bg-white border border-[#E4E7E5] text-[#11181C] hover:bg-[#F7F8F7] transition-colors"
          >
            <Package className="w-4 h-4 text-[#5B6561]" />
            Manage Stock
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E4E7E5] rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#5B6561]">Today&apos;s Sales</span>
            <ShoppingBag className="w-4 h-4 text-brand" />
          </div>
          <p className="text-2xl font-bold font-mono-num text-[#11181C] mt-2">
            {formatMoney(stats.todayRevenue, currency)}
          </p>
          <p className="text-xs text-[#5B6561] mt-1">
            {stats.todayCount} {stats.todayCount === 1 ? 'receipt' : 'receipts'} · Gross {formatMoney(stats.todayGrossProfit, currency)}
          </p>
        </div>

        <div className="bg-white border border-[#E4E7E5] rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#5B6561]">This Month Net Profit</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <p
            className={`text-2xl font-bold font-mono-num mt-2 ${
              stats.monthNetProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatMoney(stats.monthNetProfit, currency)}
          </p>
          <p className="text-xs text-[#5B6561] mt-1">
            Sales {formatMoney(stats.monthRevenue, currency)} · Exp {formatMoney(stats.monthExpenseTotal, currency)}
          </p>
        </div>

        <div className="bg-white border border-[#E4E7E5] rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#5B6561]">Stock on Hand (Cost)</span>
            <Package className="w-4 h-4 text-sky-700" />
          </div>
          <p className="text-2xl font-bold font-mono-num text-[#11181C] mt-2">
            {formatMoney(stats.stockValue, currency)}
          </p>
          <p className="text-xs text-[#5B6561] mt-1">{stats.totalProducts} active products in stock</p>
        </div>

        <div className="bg-white border border-[#E4E7E5] rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#5B6561]">Stock Alerts</span>
            <AlertTriangle className={`w-4 h-4 ${stats.lowStock.length > 0 ? 'text-amber-600' : 'text-emerald-600'}`} />
          </div>
          <p className="text-2xl font-bold font-mono-num text-[#11181C] mt-2">
            {stats.lowStock.length} <span className="text-sm font-normal text-[#5B6561]">low</span>
          </p>
          <p className="text-xs text-[#5B6561] mt-1">
            {stats.expiringSoon.length} expiring within 60 days
          </p>
        </div>
      </div>

      {/* Main Chart + Attention Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white border border-[#E4E7E5] rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-[#11181C]">{currentYear} Sales & Net Profit</h3>
              <p className="text-xs text-[#5B6561]">Monthly revenue compared with net profit after expenses</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
            >
              Full reports
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0F6E5D" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#0F6E5D" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="netGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#ECEFEE" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6C7672' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#6C7672' }} axisLine={false} tickLine={false} width={56} />
                <Tooltip
                  formatter={(value: number) => formatMoney(value, currency)}
                  contentStyle={{
                    borderRadius: 10,
                    border: '1px solid #E4E7E5',
                    fontSize: 12,
                  }}
                />
                <Area type="monotone" dataKey="Revenue" stroke="#0F6E5D" strokeWidth={2} fill="url(#revGrad)" />
                <Area type="monotone" dataKey="Net Profit" stroke="#2563EB" strokeWidth={2} fill="url(#netGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Restock & Expiry Watchlist */}
        <div className="lg:col-span-4 bg-white border border-[#E4E7E5] rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-[#11181C]">Needs Attention</h3>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-medium text-brand hover:underline"
            >
              View stock
            </button>
          </div>

          <div className="space-y-2.5 flex-1 overflow-y-auto max-h-64 pr-1">
            {stats.lowStock.length === 0 && stats.expiringSoon.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-[#11181C]">All shelves look healthy</p>
                <p className="text-xs text-[#5B6561] mt-1">No low-stock or near-expiry alerts right now.</p>
              </div>
            ) : (
              <>
                {stats.lowStock.slice(0, 4).map((item) => (
                  <div
                    key={`low-${item.id}`}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-amber-50/70 border border-amber-200/70"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#11181C] truncate">{item.name}</p>
                      <p className="text-[11px] text-amber-800">Reorder level: {item.reorderLevel}</p>
                    </div>
                    <span className="font-mono-num text-xs font-bold text-amber-900 bg-amber-100 px-2 py-0.5 rounded-md shrink-0">
                      {item.quantity} left
                    </span>
                  </div>
                ))}
                {stats.expiringSoon.slice(0, 3).map((item) => {
                  const days = daysUntilExpiry(item.expiryDate) ?? 0;
                  const expired = days <= 0;
                  return (
                    <div
                      key={`exp-${item.id}`}
                      className={`flex items-center justify-between gap-3 p-2.5 rounded-lg border ${
                        expired
                          ? 'bg-rose-50/70 border-rose-200/70'
                          : 'bg-orange-50/70 border-orange-200/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#11181C] truncate">{item.name}</p>
                        <p className="text-[11px] text-[#5B6561] flex items-center gap-1">
                          <CalendarClock className="w-3 h-3" />
                          Batch {item.batchNumber || '—'} · {item.expiryDate}
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${
                          expired ? 'bg-rose-100 text-rose-800' : 'bg-orange-100 text-orange-800'
                        }`}
                      >
                        {expired ? 'Expired' : `${days}d`}
                      </span>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Recent Counter Sales Table */}
      <div className="bg-white border border-[#E4E7E5] rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#ECEFEE]">
          <h3 className="text-sm font-semibold text-[#11181C]">Recent Sales</h3>
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="text-xs font-medium text-brand hover:underline"
          >
            View all sales
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#FAFBFA] border-b border-[#ECEFEE] text-[11px] uppercase tracking-wider text-[#5B6561]">
                <th className="px-5 py-2.5 font-semibold">Receipt</th>
                <th className="px-4 py-2.5 font-semibold">Customer</th>
                <th className="px-4 py-2.5 font-semibold">Items</th>
                <th className="px-4 py-2.5 font-semibold">Payment</th>
                <th className="px-4 py-2.5 font-semibold text-right">Total</th>
                <th className="px-5 py-2.5 font-semibold text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F2F1]">
              {stats.recentSales.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-xs text-[#5B6561]">
                    No sales recorded yet. Open Counter &amp; Sales to record your first sale.
                  </td>
                </tr>
              ) : (
                stats.recentSales.map((s) => (
                  <tr key={s.id} className="hover:bg-[#FAFBFA]">
                    <td className="px-5 py-3 font-mono-num text-xs font-semibold text-[#11181C]">{s.receiptNumber}</td>
                    <td className="px-4 py-3 text-xs text-[#3B4440]">{s.customerName || 'Walk-in'}</td>
                    <td className="px-4 py-3 text-xs text-[#5B6561]">
                      {s.items.map((i) => `${i.productName} (${i.quantity})`).join(', ')}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#F1F3F2] text-[#3B4440]">
                        {s.paymentMethod}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-xs font-semibold text-[#11181C]">
                      {formatMoney(s.total, currency)}
                    </td>
                    <td className="px-5 py-3 text-right text-xs text-[#5B6561]">{formatDateTime(s.soldAt)}</td>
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
