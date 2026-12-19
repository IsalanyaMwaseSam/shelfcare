import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Coins,
  Download,
  Edit3,
  Loader2,
  Minus,
  PackagePlus,
  Plus,
  Printer,
  ScanBarcode,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { recordSaleOffline, saveProductOffline } from '../db/localDb';
import { syncEngine } from '../sync/syncEngine';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { DataTable, type Column } from '../components/DataTable';
import { Modal } from '../components/Modal';
import { ReceiptModal } from '../components/ReceiptModal';
import { RecordScannerModal } from '../components/RecordScannerModal';
import { PRODUCT_CATEGORIES, type Product, type Sale, type SaleItem, type StockMovement } from '../types';
import { lookupBarcodeDetails } from '../utils/barcodeLookup';
import { exportToCsv, formatDateTime, formatMoney, generateReceiptNumber } from '../utils/format';

interface SalesPageProps {
  products: Product[];
  sales: Sale[];
}

interface CartLine {
  lineId: string;
  product: Product | null;
  productName: string;
  barcode: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
  lineTotal: number;
  note?: string;
}

function formatQty(q: number): string {
  return Number.isInteger(q) ? String(q) : q.toFixed(2).replace(/\.?0+$/, '');
}

export function SalesPage({ products, sales }: SalesPageProps) {
  const { user, pharmacy } = useAuth();
  const currency = pharmacy?.currency || 'UGX';
  const paymentMethods = pharmacy?.paymentMethods?.length
    ? pharmacy.paymentMethods
    : ['Cash', 'MTN MoMo', 'Airtel Money', 'Card'];

  const [view, setView] = useState<'counter' | 'history'>('counter');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [paymentMethod, setPaymentMethod] = useState(paymentMethods[0]);
  const [customerName, setCustomerName] = useState('');
  const [discount, setDiscount] = useState('0');
  const [amountReceived, setAmountReceived] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [importSalesOpen, setImportSalesOpen] = useState(false);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [completing, setCompleting] = useState(false);

  // Edit / Sell-by-Amount modal state
  const [editingLine, setEditingLine] = useState<CartLine | null>(null);
  const [editMode, setEditMode] = useState<'amount' | 'price' | 'qty'>('amount');
  const [editValue, setEditValue] = useState('');

  // Quick Custom / Unlisted Item modal
  const [customItemOpen, setCustomItemOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customAmount, setCustomAmount] = useState('');
  const [customCost, setCustomCost] = useState('');

  // Mobile basket drawer modal & auto-filled barcode quick-add modal
  const [mobileBasketOpen, setMobileBasketOpen] = useState(false);
  const [quickProductModal, setQuickProductModal] = useState<{
    barcode: string;
    name: string;
    genericName: string;
    category: string;
    unit: string;
    costPrice: string;
    sellingPrice: string;
    quantity: string;
    hint: string;
    lookingUp: boolean;
  } | null>(null);
  const [savingQuickProduct, setSavingQuickProduct] = useState(false);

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
      const existing = prev.find((c) => c.product?.id === product.id && !c.note);
      if (existing) {
        if (existing.quantity >= product.quantity) {
          setScanNotice(`Only ${formatQty(product.quantity)} in stock for ${product.name}.`);
          return prev;
        }
        const nextQty = existing.quantity + 1;
        return prev.map((c) =>
          c.lineId === existing.lineId
            ? { ...c, quantity: nextQty, lineTotal: nextQty * c.unitPrice }
            : c
        );
      }
      return [
        ...prev,
        {
          lineId: product.id,
          product,
          productName: product.name,
          barcode: product.barcode,
          quantity: 1,
          unitPrice: product.sellingPrice,
          unitCost: product.costPrice,
          lineTotal: product.sellingPrice,
        },
      ];
    });
  }, []);

  const handleBarcodeMatch = useCallback(
    (code: string) => {
      const cleanCode = code.trim();
      const clean = cleanCode.toLowerCase();
      const match = activeProducts.find(
        (p) => p.barcode.toLowerCase() === clean || p.sku.toLowerCase() === clean
      );
      if (match) {
        addToCart(match);
        setScanNotice(`Added ${match.name} (${match.barcode || match.sku})`);
        return;
      }

      setQuickProductModal({
        barcode: cleanCode,
        name: '',
        genericName: '',
        category: PRODUCT_CATEGORIES[0],
        unit: 'Pack',
        costPrice: '',
        sellingPrice: '',
        quantity: '10',
        hint: 'Checking product catalog for barcode details...',
        lookingUp: true,
      });

      void lookupBarcodeDetails(cleanCode).then((info) => {
        setQuickProductModal((prev) => {
          if (!prev || prev.barcode !== cleanCode) return prev;
          return {
            ...prev,
            lookingUp: false,
            name: prev.name || info.name || '',
            genericName: prev.genericName || info.genericName || '',
            category: info.category || prev.category,
            unit: info.unit || prev.unit,
            costPrice: prev.costPrice || (info.costPrice ? String(info.costPrice) : ''),
            sellingPrice: prev.sellingPrice || (info.sellingPrice ? String(info.sellingPrice) : ''),
            hint: info.found
              ? `Auto-filled from ${
                  info.source === 'starter' ? 'ShelfCare catalog' : 'online product directory'
                }. Confirm price & stock to save and add to basket.`
              : `New barcode (${cleanCode}). Enter item details once to save it to stock and add to basket.`,
          };
        });
      });
    },
    [activeProducts, addToCart]
  );

  const handleSaveQuickProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pharmacy || !quickProductModal || !quickProductModal.name.trim()) return;
    const sellingPrice = Math.max(0, Number(quickProductModal.sellingPrice) || 0);
    if (sellingPrice <= 0) return;

    setSavingQuickProduct(true);
    try {
      const now = new Date().toISOString();
      const qty = Math.max(1, Number(quickProductModal.quantity) || 1);
      const newProduct: Product = {
        id: crypto.randomUUID(),
        pharmacyId: pharmacy.id,
        name: quickProductModal.name.trim(),
        genericName: quickProductModal.genericName.trim(),
        sku: '',
        barcode: quickProductModal.barcode.trim(),
        category: quickProductModal.category || PRODUCT_CATEGORIES[0],
        unit: quickProductModal.unit.trim() || 'Pack',
        costPrice: Math.max(0, Number(quickProductModal.costPrice) || 0),
        sellingPrice,
        quantity: qty,
        reorderLevel: 5,
        expiryDate: '',
        batchNumber: '',
        supplier: '',
        isActive: true,
        updatedAt: now,
        deletedAt: null,
      };
      await saveProductOffline(newProduct);
      void syncEngine.syncNow();
      addToCart(newProduct);
      setScanNotice(`Saved ${newProduct.name} to stock and added to basket.`);
      setQuickProductModal(null);
    } finally {
      setSavingQuickProduct(false);
    }
  };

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

  const updateCartQty = (lineId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.lineId !== lineId) return c;
          const maxStock = c.product ? c.product.quantity : 9999;
          const nextQty = Math.round(Math.min(maxStock, c.quantity + delta) * 1000) / 1000;
          return {
            ...c,
            quantity: nextQty,
            lineTotal: Math.round(nextQty * c.unitPrice),
            note: undefined,
          };
        })
        .filter((c) => c.quantity > 0)
    );
  };

  const openLineEditor = (line: CartLine, mode: 'amount' | 'price' | 'qty' = 'amount') => {
    setEditingLine(line);
    setEditMode(mode);
    setEditValue(
      mode === 'qty'
        ? String(line.quantity)
        : mode === 'price'
        ? String(line.unitPrice)
        : String(line.lineTotal)
    );
  };

  const applyLineEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLine) return;
    const val = Number(editValue);
    if (!Number.isFinite(val) || val <= 0) return;

    setCart((prev) =>
      prev.map((c) => {
        if (c.lineId !== editingLine.lineId) return c;

        if (editMode === 'amount') {
          // Sell by UGX amount (e.g. "Panadol of 500"): deducts proportional fraction of the strip/pack
          const basePrice = c.product?.sellingPrice || c.unitPrice || val;
          const fraction = basePrice > 0 ? Math.max(0.01, Math.round((val / basePrice) * 1000) / 1000) : 1;
          const cappedFraction = c.product ? Math.min(c.product.quantity, fraction) : fraction;
          return {
            ...c,
            quantity: cappedFraction,
            unitPrice: basePrice,
            lineTotal: val,
            note: `${formatMoney(val, currency)} portion`,
          };
        }

        if (editMode === 'price') {
          // Negotiated price for full unit(s)
          return {
            ...c,
            unitPrice: val,
            lineTotal: Math.round(val * c.quantity),
            note:
              c.product && val !== c.product.sellingPrice
                ? `Agreed price (${formatMoney(val, currency)}/${c.product.unit.split(' ')[0]})`
                : undefined,
          };
        }

        // Custom / partial quantity
        const maxStock = c.product ? c.product.quantity : 9999;
        const qty = Math.round(Math.min(maxStock, val) * 1000) / 1000;
        return {
          ...c,
          quantity: qty,
          lineTotal: Math.round(c.unitPrice * qty),
          note: !Number.isInteger(qty) && c.product ? `${formatQty(qty)} x ${c.product.unit}` : undefined,
        };
      })
    );

    setEditingLine(null);
  };

  const handleAddCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(customAmount);
    if (!customName.trim() || !Number.isFinite(amount) || amount <= 0) return;
    const cost = Math.max(0, Number(customCost) || 0);

    setCart((prev) => [
      ...prev,
      {
        lineId: `custom-${crypto.randomUUID()}`,
        product: null,
        productName: customName.trim(),
        barcode: '',
        quantity: 1,
        unitPrice: amount,
        unitCost: cost,
        lineTotal: amount,
        note: 'Quick item',
      },
    ]);
    setCustomName('');
    setCustomAmount('');
    setCustomCost('');
    setCustomItemOpen(false);
  };

  const subtotal = cart.reduce((acc, c) => acc + c.lineTotal, 0);
  const totalCartItems = cart.reduce((acc, c) => acc + (Number.isInteger(c.quantity) ? c.quantity : 1), 0);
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

      const items: SaleItem[] = cart.map((c) => {
        const lineCost = c.unitCost * c.quantity;
        return {
          productId: c.product ? c.product.id : c.lineId,
          productName: c.productName,
          barcode: c.barcode,
          quantity: c.quantity,
          unitPrice: c.unitPrice,
          unitCost: c.unitCost,
          lineTotal: c.lineTotal,
          lineProfit: c.lineTotal - lineCost,
          note: c.note,
        };
      });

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

      // Aggregate stock deductions cleanly even if same product appears on multiple cart lines
      const deductedByProduct = new Map<string, { product: Product; qty: number }>();
      for (const line of cart) {
        if (!line.product) continue;
        const entry = deductedByProduct.get(line.product.id) || { product: line.product, qty: 0 };
        entry.qty += line.quantity;
        deductedByProduct.set(line.product.id, entry);
      }

      const updatedProducts: Product[] = [];
      const movements: StockMovement[] = [];

      for (const { product, qty } of deductedByProduct.values()) {
        const prevQty = product.quantity;
        const newQty = Math.max(0, Math.round((prevQty - qty) * 1000) / 1000);
        updatedProducts.push({
          ...product,
          quantity: newQty,
          updatedAt: now,
        });
        movements.push({
          id: crypto.randomUUID(),
          pharmacyId: pharmacy.id,
          productId: product.id,
          productName: product.name,
          type: 'sale',
          quantityChange: -Math.round(qty * 1000) / 1000,
          previousQty: prevQty,
          newQty,
          unitCost: product.costPrice,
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
      setMobileBasketOpen(false);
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
          {s.items
            .map((i) => (i.note ? `${i.productName} (${i.note})` : `${i.productName} x${formatQty(i.quantity)}`))
            .join(', ')}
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
    void exportToCsv(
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
        s.items.map((i) => `${i.productName} (${i.note || formatQty(i.quantity)})`).join('; '),
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#11181C] tracking-tight">Counter &amp; Sales</h2>
          <p className="text-sm text-[#5B6561]">
            Sell whole packs or loose amounts (e.g. Panadol for {formatMoney(500, currency)}) — works online and offline.
          </p>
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
                      const trimmed = search.trim();
                      const exact = activeProducts.find(
                        (p) => p.barcode.toLowerCase() === trimmed.toLowerCase() || p.sku.toLowerCase() === trimmed.toLowerCase()
                      );
                      if (exact) {
                        addToCart(exact);
                        setSearch('');
                      } else if (/^\d{6,14}$/.test(trimmed)) {
                        handleBarcodeMatch(trimmed);
                        setSearch('');
                      }
                    }
                  }}
                  placeholder="Search product name, brand, generic, SKU, or scan barcode..."
                  className="w-full pl-10 pr-9 py-2.5 text-sm bg-white border border-[#E4E7E5] rounded-xl focus:outline-none focus:border-brand"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#7D8883] hover:text-[#11181C]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setCustomItemOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold bg-white border border-[#E4E7E5] text-[#11181C] hover:bg-[#F7F8F7] shrink-0"
                title="Sell an unlisted or custom-priced item"
              >
                <Coins className="w-4 h-4 text-brand" />
                <span className="hidden sm:inline">Quick Item</span>
              </button>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-brand transition-colors shrink-0"
              >
                <ScanBarcode className="w-4 h-4" />
                <span className="hidden sm:inline">Scan</span>
              </button>
            </div>

            {search.trim().length > 0 && (
              <div className="bg-white border border-brand/35 rounded-xl shadow-sm overflow-hidden">
                <div className="px-3 py-1.5 bg-brand-soft/60 border-b border-[#ECEFEE] flex items-center justify-between text-[11px] font-semibold text-[#11181C]">
                  <span>
                    Instant Matches ({filteredProducts.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="text-[#5B6561] hover:text-[#11181C]"
                  >
                    Clear
                  </button>
                </div>
                {filteredProducts.length === 0 ? (
                  <div className="p-3 flex items-center justify-between gap-2 text-xs text-[#5B6561]">
                    <span>No stocked match for &ldquo;{search.trim()}&rdquo;</span>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomName(search.trim());
                        setCustomItemOpen(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-brand text-white font-semibold shrink-0"
                    >
                      + Quick Item
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-[#F1F3F2] max-h-64 overflow-y-auto">
                    {filteredProducts.slice(0, 6).map((product) => {
                      const inCart = cart.find((c) => c.product?.id === product.id);
                      const out = product.quantity <= 0;
                      return (
                        <button
                          key={`instant-${product.id}`}
                          type="button"
                          disabled={out}
                          onClick={() => addToCart(product)}
                          className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#F7F8F7] disabled:opacity-50"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-[#11181C] truncate">
                              {product.name}
                            </p>
                            <p className="text-[11px] text-[#5B6561] truncate">
                              {product.genericName ? `${product.genericName} · ` : ''}
                              {out ? 'Out of stock' : `${formatQty(product.quantity)} ${product.unit} left`}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-bold font-mono-num text-[#11181C]">
                              {formatMoney(product.sellingPrice, currency)}
                            </span>
                            <span
                              className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                                inCart
                                  ? 'bg-brand text-white'
                                  : 'bg-brand-soft text-brand'
                              }`}
                            >
                              {inCart ? `${formatQty(inCart.quantity)} in bag` : '+ Add'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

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
                const inCart = cart.find((c) => c.product?.id === product.id);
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
                            {formatQty(inCart.quantity)}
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
                        {out ? 'Out' : `${formatQty(product.quantity)} left`}
                      </span>
                    </div>
                  </button>
                );
              })}

              {filteredProducts.length === 0 && (
                <div className="col-span-full bg-white border border-[#E4E7E5] rounded-xl p-10 text-center">
                  <p className="text-sm font-medium text-[#11181C]">No matching products</p>
                  <p className="text-xs text-[#5B6561] mt-1">
                    Try another search term, add stock under Stock &amp; Products, or tap Quick Item above.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Checkout Cart (Desktop sticky column, Mobile modal + floating bar below) */}
          {(() => {
            const basketContent = (
              <div className="space-y-4">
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
                    <p className="text-xs text-[#7D8883]">
                      Tap an item on the left or scan a barcode. Tap &ldquo;By Amount&rdquo; in the basket for loose portions (e.g. {formatMoney(500, currency)}).
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {cart.map((line) => (
                      <div
                        key={line.lineId}
                        className="p-2.5 rounded-xl bg-[#F7F8F7] border border-[#ECEFEE] space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-[#11181C] truncate">{line.productName}</p>
                            <p className="text-[11px] font-mono-num text-[#5B6561]">
                              {line.note
                                ? `${line.note} · Total ${formatMoney(line.lineTotal, currency)}`
                                : `${formatMoney(line.unitPrice, currency)} x ${formatQty(line.quantity)} = ${formatMoney(line.lineTotal, currency)}`}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setCart((prev) => prev.filter((c) => c.lineId !== line.lineId))}
                            className="p-1 text-[#7D8883] hover:text-rose-700 shrink-0"
                            aria-label="Remove item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => openLineEditor(line, 'amount')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-white border border-[#E4E7E5] text-brand hover:border-brand transition-colors"
                          >
                            <Edit3 className="w-3 h-3" />
                            By Amount / Edit
                          </button>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => updateCartQty(line.lineId, -1)}
                              className="w-6 h-6 rounded-md bg-white border border-[#E4E7E5] flex items-center justify-center hover:bg-[#F1F3F2]"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="min-w-[2rem] text-center text-xs font-mono-num font-semibold">
                              {formatQty(line.quantity)}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(line.lineId, 1)}
                              className="w-6 h-6 rounded-md bg-white border border-[#E4E7E5] flex items-center justify-center hover:bg-[#F1F3F2]"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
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
                        placeholder={`e.g. ${Math.ceil(total / 500) * 500}`}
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
            );

            return (
              <>
                <div className="hidden lg:block lg:col-span-5 xl:col-span-4 bg-white border border-[#E4E7E5] rounded-2xl p-5 sticky top-20">
                  {basketContent}
                </div>

                {cart.length > 0 && (
                  <div className="lg:hidden fixed bottom-[calc(4.15rem+env(safe-area-inset-bottom))] inset-x-3 z-20">
                    <button
                      type="button"
                      onClick={() => setMobileBasketOpen(true)}
                      className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-brand text-white shadow-lg"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
                          <ShoppingBag className="w-4 h-4" />
                        </div>
                        <div className="text-left min-w-0">
                          <p className="text-xs font-semibold truncate">
                            {totalCartItems} {totalCartItems === 1 ? 'item' : 'items'} in basket
                          </p>
                          <p className="text-[11px] text-white/85 truncate">{paymentMethod}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-sm font-bold font-mono-num">{formatMoney(total, currency)}</span>
                        <span className="px-2.5 py-1 rounded-lg bg-white text-brand text-xs font-bold">
                          Checkout
                        </span>
                      </div>
                    </button>
                  </div>
                )}

                <Modal
                  open={mobileBasketOpen}
                  onClose={() => setMobileBasketOpen(false)}
                  title="Review & Complete Sale"
                  maxWidth="md"
                >
                  {basketContent}
                </Modal>
              </>
            );
          })()}
        </div>
      ) : (
        <DataTable
          data={activeSales}
          columns={historyColumns}
          rowKey={(s) => s.id}
          searchPlaceholder="Search receipt number, customer, payment, or item..."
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
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setImportSalesOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-brand-soft text-brand border border-brand/25 hover:opacity-90"
              >
                <Camera className="w-3.5 h-3.5" />
                Scan Written Sales
              </button>
              <button
                type="button"
                onClick={handleExportSales}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-[#E4E7E5] bg-white hover:bg-[#F7F8F7]"
              >
                <Download className="w-3.5 h-3.5" />
                Export Excel / CSV
              </button>
            </div>
          }
        />
      )}

      {/* Sell by Amount / Custom Price / Partial Qty Modal */}
      <Modal
        open={Boolean(editingLine)}
        onClose={() => setEditingLine(null)}
        title={editingLine?.productName || 'Edit Basket Item'}
        subtitle={
          editingLine?.product
            ? `Full ${editingLine.product.unit}: ${formatMoney(editingLine.product.sellingPrice, currency)}`
            : 'Adjust amount or quantity'
        }
        maxWidth="sm"
      >
        <form onSubmit={applyLineEdit} className="space-y-4">
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'amount', label: 'Sell by Amount' },
                { id: 'price', label: 'Custom Price' },
                { id: 'qty', label: 'Quantity' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setEditMode(opt.id);
                  if (editingLine) {
                    setEditValue(
                      opt.id === 'qty'
                        ? String(editingLine.quantity)
                        : opt.id === 'price'
                        ? String(editingLine.unitPrice)
                        : String(editingLine.lineTotal)
                    );
                  }
                }}
                className={`py-2 rounded-lg text-xs font-semibold border transition-colors ${
                  editMode === opt.id
                    ? 'bg-brand-soft border-brand text-brand'
                    : 'bg-[#F7F8F7] border-[#E4E7E5] text-[#5B6561]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {editMode === 'amount' && (
            <>
              <div>
                <label className="block text-xs font-medium text-[#3B4440] mb-1">
                  Amount customer is buying ({currency})
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  step="any"
                  autoFocus
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  placeholder="e.g. 500"
                  className="w-full px-3.5 py-2.5 text-base font-mono-num font-semibold bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[500, 1000, 1500, 2000, 5000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setEditValue(String(preset))}
                      className="px-2.5 py-1 rounded-md text-xs font-mono-num font-medium bg-[#F1F3F2] hover:bg-[#E4E7E5] text-[#11181C]"
                    >
                      {formatMoney(preset, currency)}
                    </button>
                  ))}
                </div>
              </div>
              {editingLine?.product && Number(editValue) > 0 && (
                <p className="text-xs text-[#5B6561] bg-[#F7F8F7] p-2.5 rounded-lg border border-[#ECEFEE]">
                  Stock deducted proportionally:{' '}
                  <strong className="font-mono-num text-[#11181C]">
                    {formatQty(
                      Math.min(
                        editingLine.product.quantity,
                        Math.max(
                          0.01,
                          Math.round((Number(editValue) / (editingLine.product.sellingPrice || 1)) * 1000) / 1000
                        )
                      )
                    )}{' '}
                    {editingLine.product.unit}
                  </strong>
                </p>
              )}
            </>
          )}

          {editMode === 'price' && (
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">
                Agreed price per unit ({currency})
              </label>
              <input
                type="number"
                required
                min="0"
                step="any"
                autoFocus
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                className="w-full px-3.5 py-2.5 text-base font-mono-num font-semibold bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
              <p className="text-[11px] text-[#5B6561] mt-1.5">
                Deducts full unit(s) from stock at the negotiated selling price.
              </p>
            </div>
          )}

          {editMode === 'qty' && (
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">
                Quantity (whole or decimal, e.g. 0.5 or 2)
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="any"
                autoFocus
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                className="w-full px-3.5 py-2.5 text-base font-mono-num font-semibold bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingLine(null)}
              className="px-4 py-2 text-sm font-medium border border-[#E4E7E5] rounded-lg text-[#4B5551]"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-brand rounded-lg">
              Apply
            </button>
          </div>
        </form>
      </Modal>

      {/* Quick Unlisted / Custom Item Modal */}
      <Modal
        open={customItemOpen}
        onClose={() => setCustomItemOpen(false)}
        title="Quick Custom Item"
        subtitle="Record a quick sale for an unlisted item or loose dose."
        maxWidth="sm"
      >
        <form onSubmit={handleAddCustomItem} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[#3B4440] mb-1">Item Description *</label>
            <input
              type="text"
              required
              autoFocus
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="e.g. Loose Panadol, Gift Wrap, Delivery"
              className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Selling Amount ({currency}) *</label>
              <input
                type="number"
                required
                min="1"
                step="any"
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                placeholder="e.g. 500"
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Est. Cost ({currency})</label>
              <input
                type="number"
                min="0"
                step="any"
                value={customCost}
                onChange={(e) => setCustomCost(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCustomItemOpen(false)}
              className="px-4 py-2 text-sm font-medium border border-[#E4E7E5] rounded-lg text-[#4B5551]"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-brand rounded-lg">
              Add to Basket
            </button>
          </div>
        </form>
      </Modal>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleBarcodeMatch}
        title="Scan Item Barcode at Counter"
      />

      <ReceiptModal sale={receiptSale} pharmacy={pharmacy} onClose={() => setReceiptSale(null)} />

      <RecordScannerModal
        open={importSalesOpen}
        mode="sales"
        products={activeProducts}
        onClose={() => setImportSalesOpen(false)}
        onImported={(count) => setScanNotice(`Imported ${count} historical sale${count === 1 ? '' : 's'} into Sales History.`)}
      />

      <Modal
        open={Boolean(quickProductModal)}
        onClose={() => setQuickProductModal(null)}
        title="Add Scanned Item & Sell"
        subtitle={quickProductModal ? `Barcode ${quickProductModal.barcode}` : ''}
        maxWidth="md"
      >
        {quickProductModal && (
          <form onSubmit={(e) => void handleSaveQuickProduct(e)} className="space-y-3.5">
            <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-brand-soft border border-brand/20 text-xs text-[#11181C]">
              {quickProductModal.lookingUp ? (
                <Loader2 className="w-4 h-4 text-brand animate-spin shrink-0 mt-0.5" />
              ) : (
                <PackagePlus className="w-4 h-4 text-brand shrink-0 mt-0.5" />
              )}
              <span>{quickProductModal.hint}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#3B4440] mb-1">Product Name</label>
                <input
                  type="text"
                  required
                  value={quickProductModal.name}
                  onChange={(e) =>
                    setQuickProductModal((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                  }
                  placeholder="e.g. Panadol Extra 500mg / Smart Oud Perfume"
                  className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B4440] mb-1">Generic / Brand Note</label>
                <input
                  type="text"
                  value={quickProductModal.genericName}
                  onChange={(e) =>
                    setQuickProductModal((prev) => (prev ? { ...prev, genericName: e.target.value } : prev))
                  }
                  placeholder="Optional"
                  className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B4440] mb-1">Category</label>
                <select
                  value={quickProductModal.category}
                  onChange={(e) =>
                    setQuickProductModal((prev) => (prev ? { ...prev, category: e.target.value } : prev))
                  }
                  className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                >
                  {PRODUCT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B4440] mb-1">Unit</label>
                <input
                  type="text"
                  value={quickProductModal.unit}
                  onChange={(e) =>
                    setQuickProductModal((prev) => (prev ? { ...prev, unit: e.target.value } : prev))
                  }
                  placeholder="Pack / Strip / Bottle"
                  className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B4440] mb-1">Initial Stock Qty</label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  required
                  value={quickProductModal.quantity}
                  onChange={(e) =>
                    setQuickProductModal((prev) => (prev ? { ...prev, quantity: e.target.value } : prev))
                  }
                  className="w-full px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B4440] mb-1">Buying Cost ({currency})</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={quickProductModal.costPrice}
                  onChange={(e) =>
                    setQuickProductModal((prev) => (prev ? { ...prev, costPrice: e.target.value } : prev))
                  }
                  placeholder="0"
                  className="w-full px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B4440] mb-1">Selling Price ({currency})</label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  required
                  value={quickProductModal.sellingPrice}
                  onChange={(e) =>
                    setQuickProductModal((prev) => (prev ? { ...prev, sellingPrice: e.target.value } : prev))
                  }
                  placeholder="e.g. 5000"
                  className="w-full px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setQuickProductModal(null)}
                className="px-4 py-2 text-sm font-medium border border-[#E4E7E5] rounded-lg text-[#4B5551]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingQuickProduct}
                className="px-4 py-2 text-sm font-semibold text-white bg-brand rounded-lg disabled:opacity-50"
              >
                {savingQuickProduct ? 'Saving...' : 'Save & Add to Basket'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
