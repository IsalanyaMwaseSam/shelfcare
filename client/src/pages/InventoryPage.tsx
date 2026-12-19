import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Camera,
  Check,
  Download,
  Edit3,
  History,
  Layers,
  PackagePlus,
  Plus,
  ScanBarcode,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { adjustStockOffline, saveProductOffline } from '../db/localDb';
import { buildStarterProducts, UGANDA_STARTER_CATALOG } from '../db/starterCatalog';
import { syncEngine } from '../sync/syncEngine';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { DataTable, type Column } from '../components/DataTable';
import { Modal } from '../components/Modal';
import { RecordScannerModal } from '../components/RecordScannerModal';
import { PRODUCT_CATEGORIES, type Expense, type Product, type StockMovement } from '../types';
import { lookupBarcodeDetails } from '../utils/barcodeLookup';
import { daysUntilExpiry, exportToCsv, formatDateTime, formatMoney } from '../utils/format';

interface InventoryPageProps {
  products: Product[];
  movements: StockMovement[];
}

type StockTab = 'all' | 'low' | 'expiring' | 'out' | 'history';

const emptyProductForm = {
  name: '',
  genericName: '',
  sku: '',
  barcode: '',
  category: 'Painkillers',
  unit: 'Strip (10s)',
  costPrice: '',
  sellingPrice: '',
  quantity: '',
  reorderLevel: '10',
  expiryDate: '',
  batchNumber: '',
  supplier: '',
};

export function InventoryPage({ products, movements }: InventoryPageProps) {
  const { user, pharmacy } = useAuth();
  const currency = pharmacy?.currency || 'UGX';

  const [tab, setTab] = useState<StockTab>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState(emptyProductForm);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerMode, setScannerMode] = useState<'field' | 'quick'>('quick');
  const [recordImportOpen, setRecordImportOpen] = useState(false);
  const [lookupHint, setLookupHint] = useState<string | null>(null);
  const scanNextRef = useRef(false);
  const wedgeBufferRef = useRef('');
  const wedgeTimerRef = useRef<number | null>(null);

  // Starter Catalog import modal
  const [starterOpen, setStarterOpen] = useState(false);
  const starterCategories = useMemo(
    () => Array.from(new Set(UGANDA_STARTER_CATALOG.map((i) => i.category))),
    []
  );
  const [selectedStarterCats, setSelectedStarterCats] = useState<string[]>(() =>
    Array.from(new Set(UGANDA_STARTER_CATALOG.map((i) => i.category)))
  );
  const [starterNotice, setStarterNotice] = useState<string | null>(null);

  // Restock / Adjust modal
  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [adjustType, setAdjustType] = useState<'restock' | 'adjustment' | 'expired'>('restock');
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustCost, setAdjustCost] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [recordAsExpense, setRecordAsExpense] = useState(true);

  const activeProducts = useMemo(
    () => products.filter((p) => !p.deletedAt).sort((a, b) => a.name.localeCompare(b.name)),
    [products]
  );

  const counts = useMemo(() => {
    const low = activeProducts.filter((p) => p.quantity > 0 && p.quantity <= p.reorderLevel).length;
    const out = activeProducts.filter((p) => p.quantity <= 0).length;
    const expiring = activeProducts.filter((p) => {
      const d = daysUntilExpiry(p.expiryDate);
      return d !== null && d <= 60;
    }).length;
    return { all: activeProducts.length, low, out, expiring };
  }, [activeProducts]);

  const filteredProducts = useMemo(() => {
    if (tab === 'low') return activeProducts.filter((p) => p.quantity > 0 && p.quantity <= p.reorderLevel);
    if (tab === 'out') return activeProducts.filter((p) => p.quantity <= 0);
    if (tab === 'expiring') {
      return activeProducts.filter((p) => {
        const d = daysUntilExpiry(p.expiryDate);
        return d !== null && d <= 60;
      });
    }
    return activeProducts;
  }, [activeProducts, tab]);

  const openAdd = () => {
    setEditing(null);
    setLookupHint(null);
    setForm(emptyProductForm);
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setLookupHint(null);
    setForm({
      name: p.name,
      genericName: p.genericName,
      sku: p.sku,
      barcode: p.barcode,
      category: p.category,
      unit: p.unit,
      costPrice: String(p.costPrice),
      sellingPrice: String(p.sellingPrice),
      quantity: String(p.quantity),
      reorderLevel: String(p.reorderLevel),
      expiryDate: p.expiryDate,
      batchNumber: p.batchNumber,
      supplier: p.supplier,
    });
    setModalOpen(true);
  };

  const saveProductAndMaybeScanNext = async (e: React.FormEvent, scanNext = false) => {
    e.preventDefault();
    if (!pharmacy) return;
    const now = new Date().toISOString();

    const record: Product = {
      id: editing ? editing.id : crypto.randomUUID(),
      pharmacyId: pharmacy.id,
      name: form.name.trim(),
      genericName: form.genericName.trim(),
      sku: form.sku.trim(),
      barcode: form.barcode.trim(),
      category: form.category,
      unit: form.unit.trim() || 'Pack',
      costPrice: Math.max(0, Number(form.costPrice) || 0),
      sellingPrice: Math.max(0, Number(form.sellingPrice) || 0),
      quantity: Math.max(0, Number(form.quantity) || 0),
      reorderLevel: Math.max(0, parseInt(form.reorderLevel, 10) || 10),
      expiryDate: form.expiryDate,
      batchNumber: form.batchNumber.trim(),
      supplier: form.supplier.trim(),
      isActive: true,
      updatedAt: now,
      deletedAt: null,
    };

    await saveProductOffline(record);
    void syncEngine.syncNow();
    setModalOpen(false);
    setStarterNotice(`Saved ${record.name} (${record.quantity} in stock).`);
    window.setTimeout(() => setStarterNotice(null), 3500);
    if (scanNext) {
      setScannerMode('quick');
      setScannerOpen(true);
    }
  };

  const openAdjust = useCallback((p: Product) => {
    setAdjustTarget(p);
    setAdjustType('restock');
    setAdjustQty('');
    setAdjustCost(String(p.costPrice));
    setAdjustReason('');
    setRecordAsExpense(true);
  }, []);

  const handleQuickBarcodeDetected = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) return;

      if (scannerMode === 'field') {
        setForm((f) => ({ ...f, barcode: code }));
        return;
      }

      const clean = code.toLowerCase();
      const existing = activeProducts.find(
        (p) => p.barcode.toLowerCase() === clean || p.sku.toLowerCase() === clean
      );
      if (existing) {
        openAdjust(existing);
        return;
      }

      // New barcode: open Add Product pre-filled from local catalog or online barcode lookup
      setEditing(null);
      setForm({ ...emptyProductForm, barcode: code });
      setLookupHint('Checking barcode database...');
      setModalOpen(true);

      const lookup = await lookupBarcodeDetails(code);
      if (lookup.found) {
        setForm((prev) => ({
          ...prev,
          barcode: code,
          name: prev.name || lookup.name || '',
          genericName: prev.genericName || lookup.genericName || '',
          category: lookup.category || prev.category,
          unit: lookup.unit || prev.unit,
          costPrice: prev.costPrice || (lookup.costPrice ? String(lookup.costPrice) : ''),
          sellingPrice: prev.sellingPrice || (lookup.sellingPrice ? String(lookup.sellingPrice) : ''),
          supplier: prev.supplier || lookup.supplier || '',
        }));
        setLookupHint(
          lookup.source === 'starter'
            ? 'Matched from Ugandan starter catalog — enter quantity & confirm prices.'
            : 'Matched product online — enter your cost, selling price & quantity.'
        );
      } else {
        setLookupHint(`Barcode ${code} captured — enter item name, prices & quantity once.`);
      }
    },
    [scannerMode, activeProducts, openAdjust]
  );

  // Support USB / Bluetooth handheld barcode scanner directly on Stock page
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || modalOpen || adjustTarget || scannerOpen) return;
      if (e.key === 'Enter' && wedgeBufferRef.current.length >= 4) {
        const scanned = wedgeBufferRef.current;
        wedgeBufferRef.current = '';
        setScannerMode('quick');
        void handleQuickBarcodeDetected(scanned);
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
  }, [modalOpen, adjustTarget, scannerOpen, handleQuickBarcodeDetected]);

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || !pharmacy || !user) return;
    const rawQty = Number(adjustQty);
    if (!rawQty || rawQty <= 0) return;

    const now = new Date().toISOString();
    const change = adjustType === 'restock' ? rawQty : -rawQty;
    const prevQty = adjustTarget.quantity;
    const newQty = Math.max(0, Math.round((prevQty + change) * 1000) / 1000);
    const unitCost = Math.max(0, Number(adjustCost) || adjustTarget.costPrice);

    const updatedProduct: Product = {
      ...adjustTarget,
      quantity: newQty,
      costPrice: adjustType === 'restock' ? unitCost : adjustTarget.costPrice,
      updatedAt: now,
    };

    const movement: StockMovement = {
      id: crypto.randomUUID(),
      pharmacyId: pharmacy.id,
      productId: adjustTarget.id,
      productName: adjustTarget.name,
      type: adjustType,
      quantityChange: change,
      previousQty: prevQty,
      newQty,
      unitCost,
      reason: adjustReason.trim() || (adjustType === 'restock' ? 'Stock replenishment' : adjustType === 'expired' ? 'Expired stock write-off' : 'Manual count adjustment'),
      createdBy: user.fullName,
      createdAt: now,
      updatedAt: now,
    };

    let expense: Expense | undefined;
    if (adjustType === 'restock' && recordAsExpense && unitCost * rawQty > 0) {
      expense = {
        id: crypto.randomUUID(),
        pharmacyId: pharmacy.id,
        title: `Restock: ${adjustTarget.name} (${rawQty} ${adjustTarget.unit})`,
        category: 'Restocking',
        amount: unitCost * rawQty,
        paymentMethod: pharmacy.paymentMethods[0] || 'Cash',
        vendor: adjustTarget.supplier || 'Wholesale Supplier',
        reference: adjustTarget.batchNumber || '',
        notes: adjustReason.trim(),
        incurredAt: now,
        recordedBy: user.fullName,
        updatedAt: now,
        deletedAt: null,
      };
    }

    await adjustStockOffline(updatedProduct, movement, expense);
    void syncEngine.syncNow();
    setStarterNotice(`Updated ${adjustTarget.name}: ${prevQty} -> ${newQty} ${adjustTarget.unit}`);
    window.setTimeout(() => setStarterNotice(null), 3500);
    setAdjustTarget(null);
    if (scanNextRef.current) {
      scanNextRef.current = false;
      setScannerMode('quick');
      setScannerOpen(true);
    }
  };

  const handleImportStarterCatalog = async () => {
    if (!pharmacy || selectedStarterCats.length === 0) return;
    const existingNames = new Set(activeProducts.map((p) => p.name.trim().toLowerCase()));
    const candidates = buildStarterProducts(pharmacy.id, selectedStarterCats);
    let added = 0;
    for (const item of candidates) {
      if (existingNames.has(item.name.trim().toLowerCase())) continue;
      await saveProductOffline(item);
      added++;
    }
    void syncEngine.syncNow();
    setStarterOpen(false);
    setStarterNotice(
      added > 0
        ? `Added ${added} starter items to your stock list.`
        : 'All selected starter items are already in your stock list.'
    );
    window.setTimeout(() => setStarterNotice(null), 4000);
  };

  const productColumns: Column<Product>[] = [
    {
      key: 'name',
      header: 'Product / Item',
      sortValue: (p) => p.name.toLowerCase(),
      render: (p) => (
        <div>
          <p className="font-semibold text-[#11181C] text-xs sm:text-sm">{p.name}</p>
          <p className="text-[11px] text-[#5B6561]">
            {p.genericName ? `${p.genericName} · ` : ''}
            {p.category}
          </p>
        </div>
      ),
    },
    {
      key: 'barcode',
      header: 'Barcode / SKU',
      render: (p) => (
        <span className="font-mono-num text-xs text-[#4B5551]">{p.barcode || p.sku || '—'}</span>
      ),
    },
    {
      key: 'quantity',
      header: 'In Stock',
      align: 'right',
      sortValue: (p) => p.quantity,
      render: (p) => {
        const badge =
          p.quantity <= 0
            ? 'bg-rose-50 text-rose-700 border-rose-200'
            : p.quantity <= p.reorderLevel
            ? 'bg-amber-50 text-amber-800 border-amber-200'
            : 'bg-emerald-50 text-emerald-700 border-emerald-200';
        const formattedQty = Number.isInteger(p.quantity)
          ? p.quantity
          : Number(p.quantity.toFixed(2));
        return (
          <span className={`inline-flex px-2 py-0.5 rounded-md text-xs font-mono-num font-semibold border ${badge}`}>
            {formattedQty} {p.unit.split(' ')[0]}
          </span>
        );
      },
    },
    {
      key: 'costPrice',
      header: 'Cost',
      align: 'right',
      sortValue: (p) => p.costPrice,
      render: (p) => <span className="font-mono-num text-xs text-[#5B6561]">{formatMoney(p.costPrice, currency)}</span>,
    },
    {
      key: 'sellingPrice',
      header: 'Selling Price',
      align: 'right',
      sortValue: (p) => p.sellingPrice,
      render: (p) => <span className="font-mono-num text-xs font-semibold text-[#11181C]">{formatMoney(p.sellingPrice, currency)}</span>,
    },
    {
      key: 'expiryDate',
      header: 'Expiry',
      sortValue: (p) => p.expiryDate || '9999-12-31',
      render: (p) => {
        if (!p.expiryDate) return <span className="text-xs text-[#7D8883]">—</span>;
        const days = daysUntilExpiry(p.expiryDate);
        const cls =
          days !== null && days <= 0
            ? 'text-rose-700 font-semibold'
            : days !== null && days <= 60
            ? 'text-amber-700 font-semibold'
            : 'text-[#5B6561]';
        return (
          <div className="text-xs whitespace-nowrap">
            <span className={`font-mono-num ${cls}`}>{p.expiryDate}</span>
            {days !== null && days <= 60 && (
              <p className="text-[10px] text-[#7D8883]">{days <= 0 ? 'Expired' : `${days}d left`}</p>
            )}
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (p) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openAdjust(p)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-brand-soft text-brand hover:opacity-90"
          >
            <PackagePlus className="w-3.5 h-3.5" />
            Restock
          </button>
          <button
            type="button"
            onClick={() => openEdit(p)}
            className="p-1.5 rounded-md border border-[#E4E7E5] text-[#5B6561] hover:text-[#11181C] hover:bg-[#F7F8F7]"
            aria-label="Edit medicine"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const movementColumns: Column<StockMovement>[] = [
    {
      key: 'createdAt',
      header: 'Date',
      sortValue: (m) => m.createdAt,
      render: (m) => <span className="text-xs text-[#5B6561]">{formatDateTime(m.createdAt)}</span>,
    },
    {
      key: 'productName',
      header: 'Medicine',
      render: (m) => <span className="text-xs font-semibold text-[#11181C]">{m.productName}</span>,
    },
    {
      key: 'type',
      header: 'Action',
      render: (m) => (
        <span className="inline-flex px-2 py-0.5 rounded-md text-[11px] font-medium capitalize bg-[#F1F3F2] text-[#3B4440]">
          {m.type}
        </span>
      ),
    },
    {
      key: 'change',
      header: 'Change',
      align: 'right',
      render: (m) => (
        <span
          className={`font-mono-num text-xs font-semibold ${
            m.quantityChange >= 0 ? 'text-emerald-700' : 'text-rose-700'
          }`}
        >
          {m.quantityChange >= 0 ? `+${m.quantityChange}` : m.quantityChange}
        </span>
      ),
    },
    {
      key: 'balance',
      header: 'Balance',
      align: 'right',
      render: (m) => (
        <span className="font-mono-num text-xs text-[#5B6561]">
          {m.previousQty} → <strong className="text-[#11181C]">{m.newQty}</strong>
        </span>
      ),
    },
    {
      key: 'reason',
      header: 'Notes',
      render: (m) => <span className="text-xs text-[#5B6561]">{m.reason || '—'}</span>,
    },
  ];

  const handleExportStock = () => {
    exportToCsv(
      `shelfcare-inventory-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Name', 'Generic', 'Category', 'Barcode', 'Unit', 'Quantity', 'Reorder Level', 'Cost Price', 'Selling Price', 'Expiry', 'Batch', 'Supplier'],
      activeProducts.map((p) => [
        p.name,
        p.genericName,
        p.category,
        p.barcode,
        p.unit,
        p.quantity,
        p.reorderLevel,
        p.costPrice,
        p.sellingPrice,
        p.expiryDate,
        p.batchNumber,
        p.supplier,
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#11181C] tracking-tight">Stock &amp; Products</h2>
          <p className="text-sm text-[#5B6561]">
            Monitor medicines, syrups, fungal creams, perfumes, cosmetics, and general retail stock in one place.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setScannerMode('quick');
              setScannerOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-brand transition-colors"
          >
            <ScanBarcode className="w-4 h-4" />
            Scan to Restock / Add
          </button>
          <button
            type="button"
            onClick={() => setRecordImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-white border border-[#E4E7E5] hover:bg-[#F7F8F7]"
          >
            <Camera className="w-3.5 h-3.5 text-brand" />
            Scan Invoice / List
          </button>
          <button
            type="button"
            onClick={() => setStarterOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-brand-soft text-brand border border-brand/25 hover:opacity-90"
          >
            <Layers className="w-3.5 h-3.5" />
            Pre-fill Starter Items
          </button>
          <button
            type="button"
            onClick={handleExportStock}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-white border border-[#E4E7E5] hover:bg-[#F7F8F7]"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white border border-[#E4E7E5] text-[#11181C] hover:bg-[#F7F8F7]"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Item
          </button>
        </div>
      </div>

      {starterNotice && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
          {starterNotice}
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'all', label: `All Stock (${counts.all})` },
            { id: 'low', label: `Low Stock (${counts.low})` },
            { id: 'expiring', label: `Expiring ≤60d (${counts.expiring})` },
            { id: 'out', label: `Out of Stock (${counts.out})` },
            { id: 'history', label: 'Movement Log', icon: History },
          ] as Array<{ id: StockTab; label: string; icon?: React.ComponentType<{ className?: string }> }>
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors ${
                tab === t.id
                  ? 'bg-brand text-white border-brand'
                  : 'bg-white border-[#E4E7E5] text-[#5B6561] hover:text-[#11181C]'
              }`}
            >
              {Icon && <Icon className="w-3.5 h-3.5" />}
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'history' ? (
        <DataTable
          data={[...movements].sort((a, b) => b.createdAt.localeCompare(a.createdAt))}
          columns={movementColumns}
          rowKey={(m) => m.id}
          searchPlaceholder="Search medicine or reason..."
          searchFilter={(m, q) =>
            m.productName.toLowerCase().includes(q) || m.reason.toLowerCase().includes(q) || m.type.includes(q)
          }
          emptyTitle="No stock movements yet"
          emptyDescription="Every sale, restock, and stock count adjustment is logged here."
        />
      ) : (
        <DataTable
          data={filteredProducts}
          columns={productColumns}
          rowKey={(p) => p.id}
          searchPlaceholder="Search name, generic, barcode, supplier, or batch..."
          searchFilter={(p, q) =>
            p.name.toLowerCase().includes(q) ||
            p.genericName.toLowerCase().includes(q) ||
            p.barcode.toLowerCase().includes(q) ||
            p.supplier.toLowerCase().includes(q) ||
            p.batchNumber.toLowerCase().includes(q)
          }
          emptyTitle="No items in this view"
          emptyDescription="Click Add Medicine to add stock to your shelf."
        />
      )}

      {/* Add / Edit Item Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Product' : 'Add New Product'}
        subtitle="Add medicines, syrups, creams, perfumes, cosmetics, or general retail items."
        maxWidth="lg"
      >
        <form onSubmit={(e) => void saveProductAndMaybeScanNext(e, false)} className="space-y-4">
          {lookupHint && (
            <div className="px-3.5 py-2 rounded-lg bg-brand-soft text-brand text-xs font-medium">
              {lookupHint}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Item / Product Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Benylin Cough Syrup, Smart Perfume 15ml"
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Brand, Generic, or Variant</label>
              <input
                type="text"
                value={form.genericName}
                onChange={(e) => setForm({ ...form, genericName: e.target.value })}
                placeholder="e.g. Acetaminophen, Eau de Parfum, 100ml"
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Barcode</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={form.barcode}
                  onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                  placeholder="Scan or type box barcode"
                  className="flex-1 px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                />
                <button
                  type="button"
                  onClick={() => {
                    setScannerMode('field');
                    setScannerOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-brand-soft text-brand border border-brand/25"
                >
                  <ScanBarcode className="w-4 h-4" />
                  Scan
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">SKU</label>
              <input
                type="text"
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                placeholder="MED-001"
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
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
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Dispensing Unit</label>
              <input
                type="text"
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                placeholder="Strip (10s), Bottle, Box, Sachet"
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Cost Price ({currency}) *</label>
              <input
                type="number"
                required
                min="0"
                step="any"
                value={form.costPrice}
                onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Selling Price ({currency}) *</label>
              <input
                type="number"
                required
                min="0"
                step="any"
                value={form.sellingPrice}
                onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Current Qty *</label>
              <input
                type="number"
                required
                min="0"
                step="any"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Low-Stock Alert</label>
              <input
                type="number"
                min="0"
                value={form.reorderLevel}
                onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Expiry Date (optional)</label>
              <input
                type="date"
                value={form.expiryDate}
                onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Batch No. (optional)</label>
              <input
                type="text"
                value={form.batchNumber}
                onChange={(e) => setForm({ ...form, batchNumber: e.target.value })}
                placeholder="e.g. B26-401"
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Supplier</label>
              <input
                type="text"
                value={form.supplier}
                onChange={(e) => setForm({ ...form, supplier: e.target.value })}
                placeholder="Wholesale distributor"
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-[#ECEFEE]">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium border border-[#E4E7E5] rounded-lg text-[#4B5551] hover:bg-[#F7F8F7]"
            >
              Cancel
            </button>
            {!editing && (
              <button
                type="button"
                onClick={(e) => {
                  const formEl = e.currentTarget.form;
                  if (formEl && formEl.reportValidity()) {
                    void saveProductAndMaybeScanNext(e as unknown as React.FormEvent, true);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold border border-brand text-brand rounded-lg hover:bg-brand-soft transition-colors"
              >
                <ScanBarcode className="w-4 h-4" />
                Save &amp; Scan Next
              </button>
            )}
            <button
              type="submit"
              className="px-5 py-2 text-sm font-semibold text-white bg-brand rounded-lg transition-colors"
            >
              {editing ? 'Save Changes' : 'Add Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Restock / Adjust Stock Modal */}
      <Modal
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title={`Update Stock — ${adjustTarget?.name || ''}`}
        subtitle={`Current quantity on shelf: ${adjustTarget?.quantity ?? 0} ${adjustTarget?.unit || ''}`}
        maxWidth="sm"
      >
        <form onSubmit={handleAdjustSubmit} className="space-y-4">
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'restock', label: 'Restock (+)' },
                { id: 'adjustment', label: 'Deduct (-)' },
                { id: 'expired', label: 'Expired (-)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAdjustType(opt.id)}
                className={`py-2 rounded-lg text-xs font-semibold border transition-colors ${
                  adjustType === opt.id
                    ? 'bg-brand-soft border-brand text-brand'
                    : 'bg-[#F7F8F7] border-[#E4E7E5] text-[#5B6561]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Quantity *</label>
              <input
                type="number"
                required
                min="0.01"
                step="any"
                autoFocus
                value={adjustQty}
                onChange={(e) => setAdjustQty(e.target.value)}
                placeholder="e.g. 50"
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
              <div className="flex flex-wrap gap-1 mt-1.5">
                {[10, 20, 50, 100].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAdjustQty(String(preset))}
                    className="px-2 py-0.5 rounded text-[11px] font-mono-num font-medium bg-[#F1F3F2] hover:bg-[#E4E7E5] text-[#11181C]"
                  >
                    +{preset}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Unit Cost ({currency})</label>
              <input
                type="number"
                min="0"
                step="any"
                value={adjustCost}
                onChange={(e) => setAdjustCost(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#3B4440] mb-1">Reason / Invoice reference</label>
            <input
              type="text"
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              placeholder="e.g. Delivery invoice #4421"
              className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
            />
          </div>

          {adjustType === 'restock' && (
            <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#F7F8F7] border border-[#ECEFEE] cursor-pointer">
              <input
                type="checkbox"
                checked={recordAsExpense}
                onChange={(e) => setRecordAsExpense(e.target.checked)}
                className="mt-0.5 rounded border-[#D4D9D6] accent-brand"
              />
              <span className="text-xs text-[#3B4440]">
                Also log total purchase ({formatMoney((Number(adjustQty) || 0) * (Number(adjustCost) || 0), currency)}) as a Restocking expense
              </span>
            </label>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAdjustTarget(null)}
              className="px-4 py-2 text-sm font-medium border border-[#E4E7E5] rounded-lg text-[#4B5551]"
            >
              Cancel
            </button>
            <button
              type="submit"
              onClick={() => {
                scanNextRef.current = true;
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold border border-brand text-brand rounded-lg hover:bg-brand-soft"
            >
              <ScanBarcode className="w-4 h-4" />
              Save &amp; Scan Next
            </button>
            <button
              type="submit"
              onClick={() => {
                scanNextRef.current = false;
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-brand rounded-lg"
            >
              <ArrowUpDown className="w-4 h-4" />
              Save Update
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={starterOpen}
        onClose={() => setStarterOpen(false)}
        title="Pre-fill Ugandan Starter Catalog"
        subtitle="Select categories to load ready-made items (existing items with the same name will not be duplicated)."
        maxWidth="md"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {starterCategories.map((cat) => {
              const count = UGANDA_STARTER_CATALOG.filter((i) => i.category === cat).length;
              const selected = selectedStarterCats.includes(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() =>
                    setSelectedStarterCats((prev) =>
                      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
                    )
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    selected
                      ? 'bg-brand-soft border-brand text-brand'
                      : 'bg-[#F7F8F7] border-[#E4E7E5] text-[#5B6561]'
                  }`}
                >
                  {selected && <Check className="w-3.5 h-3.5" />}
                  {cat} ({count})
                </button>
              );
            })}
          </div>
          <p className="text-xs text-[#5B6561]">
            Includes common Ugandan cough syrups, antifungal tubes, painkillers, capsules, antimalarials, perfumes, lotions, and personal care items with editable UGX prices.
          </p>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#ECEFEE]">
            <button
              type="button"
              onClick={() => setStarterOpen(false)}
              className="px-4 py-2 text-sm font-medium border border-[#E4E7E5] rounded-lg text-[#4B5551]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedStarterCats.length === 0}
              onClick={() => void handleImportStarterCatalog()}
              className="px-4 py-2 text-sm font-semibold text-white bg-brand rounded-lg disabled:opacity-50"
            >
              Add Selected Items
            </button>
          </div>
        </div>
      </Modal>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => void handleQuickBarcodeDetected(code)}
        title={scannerMode === 'quick' ? 'Scan Item to Restock or Add' : 'Scan Product Barcode'}
      />

      <RecordScannerModal
        open={recordImportOpen}
        mode="products"
        products={activeProducts}
        onClose={() => setRecordImportOpen(false)}
        onImported={(count) => {
          setStarterNotice(`Imported ${count} item${count === 1 ? '' : 's'} into Stock & Products.`);
          window.setTimeout(() => setStarterNotice(null), 4000);
        }}
      />
    </div>
  );
}
