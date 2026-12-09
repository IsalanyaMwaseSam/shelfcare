import type { Expense, Sale } from '../types';

export interface PeriodMetrics {
  key: string;
  label: string;
  salesCount: number;
  revenue: number;
  cogs: number;
  grossProfit: number;
  expenses: number;
  netProfit: number;
  marginPct: number;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function computeMonthlyBreakdown(sales: Sale[], expenses: Expense[], year: number): PeriodMetrics[] {
  return MONTH_NAMES.map((name, monthIdx) => {
    const monthSales = sales.filter((s) => {
      if (s.deletedAt) return false;
      const d = new Date(s.soldAt);
      return d.getFullYear() === year && d.getMonth() === monthIdx;
    });
    const monthExpenses = expenses.filter((e) => {
      if (e.deletedAt) return false;
      const d = new Date(e.incurredAt);
      return d.getFullYear() === year && d.getMonth() === monthIdx;
    });

    const revenue = monthSales.reduce((acc, s) => acc + s.total, 0);
    const cogs = monthSales.reduce((acc, s) => acc + s.costTotal, 0);
    const grossProfit = revenue - cogs;
    const totalExpenses = monthExpenses.reduce((acc, e) => acc + e.amount, 0);
    const netProfit = grossProfit - totalExpenses;
    const marginPct = revenue > 0 ? (netProfit / revenue) * 100 : 0;

    return {
      key: `${year}-${String(monthIdx + 1).padStart(2, '0')}`,
      label: `${name} ${year}`,
      salesCount: monthSales.length,
      revenue,
      cogs,
      grossProfit,
      expenses: totalExpenses,
      netProfit,
      marginPct,
    };
  });
}

export function computeQuarterlyBreakdown(sales: Sale[], expenses: Expense[], year: number): PeriodMetrics[] {
  const monthly = computeMonthlyBreakdown(sales, expenses, year);
  return [0, 1, 2, 3].map((q) => {
    const slice = monthly.slice(q * 3, q * 3 + 3);
    const salesCount = slice.reduce((acc, m) => acc + m.salesCount, 0);
    const revenue = slice.reduce((acc, m) => acc + m.revenue, 0);
    const cogs = slice.reduce((acc, m) => acc + m.cogs, 0);
    const grossProfit = revenue - cogs;
    const totalExpenses = slice.reduce((acc, m) => acc + m.expenses, 0);
    const netProfit = grossProfit - totalExpenses;
    const marginPct = revenue > 0 ? (netProfit / revenue) * 100 : 0;

    return {
      key: `${year}-Q${q + 1}`,
      label: `Q${q + 1} ${year}`,
      salesCount,
      revenue,
      cogs,
      grossProfit,
      expenses: totalExpenses,
      netProfit,
      marginPct,
    };
  });
}

export function computeYearlyBreakdown(sales: Sale[], expenses: Expense[]): PeriodMetrics[] {
  const yearsSet = new Set<number>([new Date().getFullYear()]);
  for (const s of sales) {
    if (!s.deletedAt) yearsSet.add(new Date(s.soldAt).getFullYear());
  }
  for (const e of expenses) {
    if (!e.deletedAt) yearsSet.add(new Date(e.incurredAt).getFullYear());
  }
  const years = Array.from(yearsSet).sort((a, b) => a - b);

  return years.map((year) => {
    const yrSales = sales.filter((s) => !s.deletedAt && new Date(s.soldAt).getFullYear() === year);
    const yrExpenses = expenses.filter((e) => !e.deletedAt && new Date(e.incurredAt).getFullYear() === year);

    const revenue = yrSales.reduce((acc, s) => acc + s.total, 0);
    const cogs = yrSales.reduce((acc, s) => acc + s.costTotal, 0);
    const grossProfit = revenue - cogs;
    const totalExpenses = yrExpenses.reduce((acc, e) => acc + e.amount, 0);
    const netProfit = grossProfit - totalExpenses;
    const marginPct = revenue > 0 ? (netProfit / revenue) * 100 : 0;

    return {
      key: String(year),
      label: String(year),
      salesCount: yrSales.length,
      revenue,
      cogs,
      grossProfit,
      expenses: totalExpenses,
      netProfit,
      marginPct,
    };
  });
}

export interface TopProductRow {
  productId: string;
  productName: string;
  unitsSold: number;
  revenue: number;
  profit: number;
}

export function computeTopProducts(sales: Sale[], year?: number): TopProductRow[] {
  const map = new Map<string, TopProductRow>();
  for (const s of sales) {
    if (s.deletedAt) continue;
    if (year && new Date(s.soldAt).getFullYear() !== year) continue;
    for (const item of s.items) {
      const existing = map.get(item.productId) || {
        productId: item.productId,
        productName: item.productName,
        unitsSold: 0,
        revenue: 0,
        profit: 0,
      };
      existing.unitsSold += item.quantity;
      existing.revenue += item.lineTotal;
      existing.profit += item.lineProfit;
      map.set(item.productId, existing);
    }
  }
  return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
}
