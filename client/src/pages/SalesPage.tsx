import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Minus,
  Plus,
  Printer,
  ScanBarcode,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { recordSaleOffline } from '../db/localDb';
import { syncEngine } from '../sync/syncEngine';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { DataTable, type Column } from '../components/DataTable';
import { ReceiptModal } from '../components/ReceiptModal';
import type { Product, Sale, SaleItem, StockMovement } from '../types';
import { exportToCsv, formatDateTime, formatMoney, generateReceiptNumber } from '../utils/format';

interface SalesPageProps {
  products: Product[];
  sales: Sale[];
}

interface CartLine {
  product: Product;
  quantity: number;
}

export function SalesPage({ products, sales }: SalesPageProps) {
  const { user, pharmacy } = useAuth();
  const currency = pharmacy?.currency || 'UGX';
  const paymentMethods = pharmacy?.paymentMethods?.length ? pharmacy.paymentMethods : ['Cash', 'MTN MoMo', 'Airtel Money', 'Card'];

  const [view, setView] = useState<'counter' | 'history'>('counter');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [paymentMethod, setPaymentMethod] = useState(paymentMethods[0]);
  const [customerName, setCustomerName] = useState('');
  const [discount, setDiscount] = useState('0');
  const [amountReceived, setAmountReceived] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [completing, setCompleting] = useState(false);

  // Hardware USB / Bluetooth barcode scanner keyboard-wedge listener
  const wedgeBufferRef = useRef('');
  const wedgeTimerRef = useRef<number | null>(null);

  const activeProducts = useMemo(
    () => products.filter((p) => !p.deletedAt && p.isActive).sort((a, b) => a.name.localeCompare(b.name)),
    [products]
  );

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    activeProducts.forEach((p) => set.add(p.category || 'General'));
    return Array.from(set);
  }, [activeProducts]);

  const addToCart = useCallback((product: Product) => {
    if (product.quantity <= 0) {
      setScanNotice(`${product.name} is currently out of stock.`);
      return;
    }
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.quantity) {
          setScanNotice(`Only ${product.quantity} in stock for ${product.name}.`);
          return prev;
        }
        return prev.map((c) => (c.product.id === product.id ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [...prev, { product, quantity: 1 }];
    });
  }, []);

  const handleBarcodeMatch = useCallback(
    (code: string) => {
      const clean = code.trim().toLowerCase();
      const match = activeProducts.find(
        (p) => p.barcode.toLowerCase() === clean || p.sku.toLowerCase() === clean
      );
      if (match) {
        addToCart(match);
        setScanNotice(`Added ${match.name} (${match.barcode || match.sku})`);
      } else {
        setScanNotice(`No item found matching barcode "${code}". Add it in Stock & Expiry first.`);
      }
    },
    [activeProducts, addToCart]
  );

  useEffect(() => {
    if (view !== 'counter') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Enter' && wedgeBufferRef.current.length >= 4) {
        handleBarcodeMatch(wedgeBufferRef.current);
        wedgeBufferRef.current = '';
        return;
      }
      if (e.key.length === 1) {
        wedgeBufferRef.current += e.key;
        if (wedgeTimerRef.current) window.clearTimeout(wedgeTimerRef.current);
        wedgeTimerRef.current = window.setTimeout(() => {
          wedgeBufferRef.current = '';
        }, 120);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, handleBarcodeMatch]);

  useEffect(() => {
    if (!scanNotice) return;
    const t = window.setTimeout(() => setScanNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [scanNotice]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.genericName.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      );
    });
  }, [activeProducts, search, categoryFilter]);

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.product.id !== productId) return c;
          const nextQty = Math.min(c.product.quantity, c.quantity + delta);
          return { ...c, quantity: nextQty };
        })
        .filter((c) => c.quantity > 0)
    );
  };

  const subtotal = cart.reduce((acc, c) => acc + c.product.sellingPrice * c.quantity, 0);
  const discountVal = Math.max(0, Math.min(subtotal, Number(discount) || 0));
  const taxRate = pharmacy?.taxRate || 0;
  const tax = ((subtotal - discountVal) * taxRate) / 100;
  const total = Math.max(0, subtotal - discountVal + tax);
  const changeDue = amountReceived ? Math.max(0, Number(amountReceived) - total) : 0;

  const completeSale = async () => {
    if (!pharmacy || !user || cart.length === 0) return;
    setCompleting(true);
    try {
      const now = new Date().toISOString();
      const saleId = crypto.randomUUID();
      const receiptNumber = generateReceiptNumber();

      const items: SaleItem[] = cart.map((c) => ({
        productId: c.product.id,
        productName: c.product.name,
        barcode: c.product.barcode,
        quantity: c.quantity,
        unitPrice: c.product.sellingPrice,
        unitCost: c.product.costPrice,
        lineTotal: c.product.sellingPrice * c.quantity,
        lineProfit: (c.product.sellingPrice - c.product.costPrice) * c.quantity,
      }));

      const costTotal = items.reduce((acc, i) => acc + i.unitCost * i.quantity, 0);
      const profit = total - tax - costTotal;

      const sale: Sale = {
        id: saleId,
        pharmacyId: pharmacy.id,
        receiptNumber,
        cashierId: user.id,
        cashierName: user.fullName,
        customerName: customerName.trim() || 'Walk-in Customer',
        paymentMethod,
        subtotal,
        discount: discountVal,
        tax,
        total,
        costTotal,
        profit,
        notes: '',
        items,
        soldAt: now,
        updatedAt: now,
        deletedAt: null,
      };

      const updatedProducts: Product[] = [];
      const movements: StockMovement[] = [];

      for (const line of cart) {
        const prevQty = line.product.quantity;
        const newQty = Math.max(0, prevQty - line.quantity);
        updatedProducts.push({
          ...line.product,
          quantity: newQty,
          updatedAt: now,
        });
        movements.push({
          id: crypto.randomUUID(),
          pharmacyId: pharmacy.id,
          productId: line.product.id,
          productName: line.product.name,
          type: 'sale',
          quantityChange: -line.quantity,
          previousQty: prevQty,
          newQty,
          unitCost: line.product.costPrice,
          reason: `Sale ${receiptNumber}`,
          createdBy: user.fullName,
          createdAt: now,
          updatedAt: now,
        });
      }

      await recordSaleOffline(sale, updatedProducts, movements);
      void syncEngine.syncNow();

      setCart([]);
      setCustomerName('');
      setDiscount('0');
      setAmountReceived('');
      setReceiptSale(sale);
    } finally {
      setCompleting(false);
    }
  };

  const activeSales = useMemo(
    () => sales.filter((s) => !s.deletedAt).sort((a, b) => b.soldAt.localeCompare(a.soldAt)),
    [sales]
  );

  const historyColumns: Column<Sale>[] = [
    {
      key: 'receiptNumber',
      header: 'Receipt',
      sortValue: (s) => s.receiptNumber,
      render: (s) => <span className="font-mono-num text-xs font-semibold text-[#11181C]">{s.receiptNumber}</span>,
    },
    {
      key: 'soldAt',
      header: 'Date & Time',
      sortValue: (s) => s.soldAt,
      render: (s) => <span className="text-xs text-[#5B6561]">{formatDateTime(s.soldAt)}</span>,
    },
    {
      key: 'customer',
      header: 'Customer',
      sortValue: (s) => s.customerName,
      render: (s) => <span className="text-xs text-[#11181C]">{s.customerName || 'Walk-in'}</span>,
    },
    {
      key: 'items',
      header: 'Items Sold',
      render: (s) => (
        <span className="text-xs text-[#5B6561] line-clamp-1 max-w-xs">
          {s.items.map((i) => `${i.productName} x${i.quantity}`).join(', ')}
        </span>
      ),
    },
    {
      key: 'paymentMethod',
      header: 'Payment',
      sortValue: (s) => s.paymentMethod,
      render: (s) => (
        <span className="inline-flex px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#F1F3F2] text-[#3B4440]">
          {s.paymentMethod}
        </span>
      ),
    },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      sortValue: (s) => s.total,
      render: (s) => <span className="font-mono-num text-xs font-semibold text-[#11181C]">{formatMoney(s.total, currency)}</span>,
    },
    {
      key: 'profit',
      header: 'Profit',
      align: 'right',
      sortValue: (s) => s.profit,
      render: (s) => (
        <span className="font-mono-num text-xs font-medium text-emerald-700">{formatMoney(s.profit, currency)}</span>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (s) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setReceiptSale(s);
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-[#3B4440] border border-[#E4E7E5] hover:bg-[#F7F8F7]"
        >
          <Printer className="w-3.5 h-3.5" />
          Receipt
        </button>
      ),
    },
  ];

  const handleExportSales = () => {
    exportToCsv(
      `shelfcare-sales-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Receipt', 'Date', 'Customer', 'Payment', 'Subtotal', 'Discount', 'Tax', 'Total', 'Gross Profit', 'Items'],
      activeSales.map((s) => [
        s.receiptNumber,
        formatDateTime(s.soldAt),
        s.customerName,
        s.paymentMethod,
        s.subtotal,
        s.discount,
        s.tax,
        s.total,
        s.profit,
        s.items.map((i) => `${i.productName} (${i.quantity})`).join('; '),
      ])
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#11181C] tracking-tight">Counter &amp; Sales</h2>
          <p className="text-sm text-[#5B6561]">Scan or tap medicines, perfumes, and shop items to check out quickly — online or offline.</p>
        </div>
        <div className="inline-flex p-1 rounded-xl bg-white border border-[#E4E7E5] self-start">
          <button
            type="button"
            onClick={() => setView('counter')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              view === 'counter' ? 'bg-brand text-white' : 'text-[#5B6561] hover:text-[#11181C]'
            }`}
          >
            New Sale
          </button>
          <button
            type="button"
            onClick={() => setView('history')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              view === 'history' ? 'bg-brand text-white' : 'text-[#5B6561] hover:text-[#11181C]'
            }`}
          >
            Sales History ({activeSales.length})
          </button>
        </div>
      </div>

      {scanNotice && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
          <span>{scanNotice}</span>
        </div>
      )}

      {view === 'counter' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Product Picker */}
          <div className="lg:col-span-7 xl:col-span-8 space-y-3">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#7D8883] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && search.trim()) {
                      const exact = activeProducts.find(
                        (p) => p.barcode.toLowerCase() === search.trim().toLowerCase()
                      );
                      if (exact) {
                        addToCart(exact);
                        setSearch('');
                      }
                    }
                  }}
                  placeholder="Search product name, brand, generic, SKU, or scan barcode..."
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-[#E4E7E5] rounded-xl focus:outline-none focus:border-brand"
                />
              </div>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-brand transition-colors shrink-0"
              >
                <ScanBarcode className="w-4 h-4" />
                <span className="hidden sm:inline">Scan Barcode</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {categories.map((cat) => (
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

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredProducts.map((product) => {
                const inCart = cart.find((c) => c.product.id === product.id);
                const out = product.quantity <= 0;
                const low = !out && product.quantity <= product.reorderLevel;
                return (
                  <button
                    key={product.id}
                    type="button"
                    disabled={out}
                    onClick={() => addToCart(product)}
                    className={`text-left p-3.5 rounded-xl border bg-white transition-all flex flex-col justify-between gap-2.5 ${
                      out
                        ? 'opacity-55 cursor-not-allowed border-[#ECEFEE]'
                        : inCart
                        ? 'border-brand ring-1 ring-brand/25 shadow-xs'
                        : 'border-[#E4E7E5] hover:border-[#BFC7C3] hover:shadow-xs'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-[#11181C] leading-snug">{product.name}</p>
                        {inCart && (
                          <span className="px-1.5 py-0.5 rounded-md text-[11px] font-mono-num font-bold bg-brand text-white">
                            {inCart.quantity}
                          </span>
                        )}
                      </div>
                      {product.genericName && (
                        <p className="text-[11px] text-[#5B6561] truncate mt-0.5">{product.genericName}</p>
                      )}
                    </div>

                    <div className="flex items-end justify-between gap-2 pt-1 border-t border-[#F3F5F4]">
                      <div>
                        <p className="text-sm font-bold font-mono-num text-[#11181C]">
                          {formatMoney(product.sellingPrice, currency)}
                        </p>
                        <p className="text-[10px] text-[#7D8883]">{product.unit}</p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-mono-num font-medium ${
                          out
                            ? 'bg-rose-50 text-rose-700'
                            : low
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-[#F1F3F2] text-[#4B5551]'
                        }`}
                      >
                        {out ? 'Out' : `${product.quantity} left`}
                      </span>
                    </div>
                  </button>
                );
              })}

              {filteredProducts.length === 0 && (
                <div className="col-span-full bg-white border border-[#E4E7E5] rounded-xl p-10 text-center">
                  <p className="text-sm font-medium text-[#11181C]">No matching medicines</p>
                  <p className="text-xs text-[#5B6561] mt-1">Try another search term or add stock under Stock &amp; Expiry.</p>
                </div>
              )}
            </div>
          </div>

          {/* Checkout Cart */}
          <div className="lg:col-span-5 xl:col-span-4 bg-white border border-[#E4E7E5] rounded-2xl p-5 sticky top-20 space-y-4">
            <div className="flex items-center justify-between border-b border-[#ECEFEE] pb-3">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-brand" />
                <h3 className="text-sm font-semibold text-[#11181C]">Current Basket</h3>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs text-[#5B6561] hover:text-rose-700"
                >
                  Clear
                </button>
              )}
            </div>

            {cart.length === 0 ? (
              <div className="py-10 text-center space-y-1">
                <p className="text-sm font-medium text-[#3B4440]">Basket is empty</p>
                <p className="text-xs text-[#7D8883]">Tap a medicine on the left or scan a barcode to start a sale.</p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {cart.map((line) => (
                  <div
                    key={line.product.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F7F8F7] border border-[#ECEFEE]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#11181C] truncate">{line.product.name}</p>
                      <p className="text-[11px] font-mono-num text-[#5B6561]">
                        {formatMoney(line.product.sellingPrice, currency)} each
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateCartQty(line.product.id, -1)}
                        className="w-6 h-6 rounded-md bg-white border border-[#E4E7E5] flex items-center justify-center hover:bg-[#F1F3F2]"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-6 text-center text-xs font-mono-num font-semibold">{line.quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(line.product.id, 1)}
                        className="w-6 h-6 rounded-md bg-white border border-[#E4E7E5] flex items-center justify-center hover:bg-[#F1F3F2]"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateCartQty(line.product.id, -line.quantity)}
                        className="p-1 text-[#7D8883] hover:text-rose-700"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-3 pt-2 border-t border-[#ECEFEE]">
              <div>
                <label className="block text-[11px] font-medium text-[#5B6561] mb-1">Payment Method</label>
                <div className="flex flex-wrap gap-1.5">
                  {paymentMethods.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPaymentMethod(m)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        paymentMethod === m
                          ? 'bg-brand-soft border-brand text-brand'
                          : 'bg-[#F7F8F7] border-[#E4E7E5] text-[#5B6561]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#5B6561] mb-1">Customer (optional)</label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Walk-in"
                    className="w-full px-2.5 py-2 text-xs bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5B6561] mb-1">Discount ({currency})</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                  />
                </div>
              </div>

              {paymentMethod === 'Cash' && cart.length > 0 && (
                <div>
                  <label className="block text-[11px] font-medium text-[#5B6561] mb-1">Cash tendered (for change)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={amountReceived}
                    onChange={(e) => setAmountReceived(e.target.value)}
                    placeholder={`e.g. ${Math.ceil(total / 100) * 100}`}
                    className="w-full px-2.5 py-2 text-xs font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                  />
                </div>
              )}

              <div className="space-y-1.5 pt-2 border-t border-[#ECEFEE] text-xs">
                <div className="flex justify-between text-[#5B6561]">
                  <span>Subtotal</span>
                  <span className="font-mono-num">{formatMoney(subtotal, currency)}</span>
                </div>
                {discountVal > 0 && (
                  <div className="flex justify-between text-[#5B6561]">
                    <span>Discount</span>
                    <span className="font-mono-num">-{formatMoney(discountVal, currency)}</span>
                  </div>
                )}
                {tax > 0 && (
                  <div className="flex justify-between text-[#5B6561]">
                    <span>Tax ({taxRate}%)</span>
                    <span className="font-mono-num">{formatMoney(tax, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-bold text-[#11181C] pt-1">
                  <span>Total</span>
                  <span className="font-mono-num">{formatMoney(total, currency)}</span>
                </div>
                {paymentMethod === 'Cash' && Number(amountReceived) >= total && total > 0 && (
                  <div className="flex justify-between text-xs font-semibold text-emerald-700">
                    <span>Change Due</span>
                    <span className="font-mono-num">{formatMoney(changeDue, currency)}</span>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={cart.length === 0 || completing}
                onClick={() => void completeSale()}
                className="w-full py-3 rounded-xl text-sm font-semibold text-white bg-brand transition-colors disabled:opacity-45"
              >
                {completing ? 'Saving sale...' : `Complete Sale · ${formatMoney(total, currency)}`}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <DataTable
          data={activeSales}
          columns={historyColumns}
          rowKey={(s) => s.id}
          searchPlaceholder="Search receipt number, customer, payment, or medicine..."
          searchFilter={(s, q) =>
            s.receiptNumber.toLowerCase().includes(q) ||
            s.customerName.toLowerCase().includes(q) ||
            s.paymentMethod.toLowerCase().includes(q) ||
            s.items.some((i) => i.productName.toLowerCase().includes(q))
          }
          emptyTitle="No sales recorded yet"
          emptyDescription="Completed counter sales will appear in this ledger."
          onRowClick={(s) => setReceiptSale(s)}
          toolbarRight={
            <button
              type="button"
              onClick={handleExportSales}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-[#E4E7E5] bg-white hover:bg-[#F7F8F7]"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          }
        />
      )}

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleBarcodeMatch}
        title="Scan Item Barcode at Counter"
      />

      <ReceiptModal sale={receiptSale} pharmacy={pharmacy} onClose={() => setReceiptSale(null)} />
    </div>
  );
}
