import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  FileSpreadsheet,
  FileText,
  Loader2,
  Plus,
  RotateCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { recordSaleOffline, saveExpenseOffline, saveProductOffline } from '../db/localDb';
import { syncEngine } from '../sync/syncEngine';
import {
  EXPENSE_CATEGORIES,
  PRODUCT_CATEGORIES,
  type Expense,
  type Product,
  type Sale,
  type SaleItem,
  type StockMovement,
} from '../types';
import { exportToCsv, generateReceiptNumber } from '../utils/format';
import { preprocessImageForOcr } from '../utils/imagePreprocess';
import {
  parseExpenseLines,
  parseProductLines,
  parseSaleLines,
  type ImportMode,
  type ParsedExpenseRow,
  type ParsedProductRow,
  type ParsedSaleRow,
} from '../utils/recordParser';
import { Modal } from './Modal';

interface RecordScannerModalProps {
  open: boolean;
  mode: ImportMode;
  products?: Product[];
  onClose: () => void;
  onImported?: (count: number) => void;
}

export function RecordScannerModal({
  open,
  mode,
  products = [],
  onClose,
  onImported,
}: RecordScannerModalProps) {
  const { user, pharmacy } = useAuth();
  const currency = pharmacy?.currency || 'UGX';
  const paymentMethods = pharmacy?.paymentMethods?.length
    ? pharmacy.paymentMethods
    : ['Cash', 'MTN MoMo', 'Airtel Money', 'Card'];
  const today = new Date().toISOString().slice(0, 10);

  const [sourceTab, setSourceTab] = useState<'photo' | 'paste' | 'csv'>('photo');
  const [defaultDate, setDefaultDate] = useState(today);
  const [rawText, setRawText] = useState('');
  const [previewImg, setPreviewImg] = useState<string | null>(null);
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [ocrProgress, setOcrProgress] = useState<number | null>(null);
  const [ocrStatus, setOcrStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [expenseRows, setExpenseRows] = useState<ParsedExpenseRow[]>([]);
  const [saleRows, setSaleRows] = useState<ParsedSaleRow[]>([]);
  const [productRows, setProductRows] = useState<ParsedProductRow[]>([]);

  const activeProducts = useMemo(
    () => products.filter((p) => !p.deletedAt),
    [products]
  );

  const parseAndLoad = (text: string, replaceRows = false) => {
    setError(null);
    if (!text.trim()) {
      setError('No readable lines found yet. Try brighter lighting, Rotate 90°, or Fast Ledger Entry.');
      return;
    }

    if (mode === 'expenses') {
      const parsed = parseExpenseLines(text, paymentMethods, defaultDate);
      if (parsed.length === 0) {
        setError('Could not detect clear expense lines. Check the recognized text or enter lines in Fast Ledger Entry (e.g. "Rent 180000").');
        return;
      }
      setExpenseRows((prev) => (replaceRows ? parsed : [...prev, ...parsed]));
    } else if (mode === 'sales') {
      const parsed = parseSaleLines(text, activeProducts, paymentMethods, defaultDate);
      if (parsed.length === 0) {
        setError('Could not detect clear sale lines. Example format: "Paracetamol 500mg x2 4000 MoMo".');
        return;
      }
      setSaleRows((prev) => (replaceRows ? parsed : [...prev, ...parsed]));
    } else {
      const parsed = parseProductLines(text);
      if (parsed.length === 0) {
        setError('Could not detect clear stock rows. Example format: "Benylin Syrup, 24, 12000, 18000".');
        return;
      }
      setProductRows((prev) => (replaceRows ? parsed : [...prev, ...parsed]));
    }
  };

  const runOcrOnFile = async (file: File, rotation: number, replaceRows: boolean) => {
    setError(null);
    setOcrProgress(0);
    setOcrStatus('Cleaning & enhancing image...');

    try {
      const processed = await preprocessImageForOcr(file, rotation);
      setPreviewImg(processed.dataUrl);

      const { createWorker, PSM } = await import('tesseract.js');
      const worker = await createWorker('eng', 1, {
        logger: (m) => {
          if (m.status) setOcrStatus(m.status);
          if (typeof m.progress === 'number') setOcrProgress(Math.round(m.progress * 100));
        },
      });
      try {
        await worker.setParameters({
          tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
          preserve_interword_spaces: '1',
        });
        const result = await worker.recognize(processed.dataUrl);
        const extracted = result.data.text || '';
        setRawText(extracted);
        setOcrProgress(null);
        setOcrStatus(null);
        parseAndLoad(extracted, replaceRows);
      } finally {
        await worker.terminate();
      }
    } catch {
      setOcrProgress(null);
      setOcrStatus(null);
      setError(
        'Could not run photo text recognition (first photo scan needs brief internet to load the language pack, or use Fast Ledger Entry / CSV).'
      );
    }
  };

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSourceFile(file);
    setRotationDeg(0);
    await runOcrOnFile(file, 0, false);
  };

  const handleRotateAndRescan = async () => {
    if (!sourceFile || ocrProgress !== null) return;
    const nextRot = (rotationDeg + 90) % 360;
    setRotationDeg(nextRot);
    await runOcrOnFile(sourceFile, nextRot, true);
  };

  const handleCsvSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawText(text);
    parseAndLoad(text);
  };

  const handleDownloadTemplate = () => {
    if (mode === 'expenses') {
      void exportToCsv(
        'shelfcare-expenses-template.csv',
        ['Date', 'Description', 'Category', 'Vendor', 'Payment Method', 'Amount'],
        [
          [today, 'Shop Monthly Rent', 'Rent', 'Ntinda Plaza', 'MTN MoMo', 180000],
          [today, 'UMEME Electricity Bill', 'Utilities', 'UMEME', 'Airtel Money', 55000],
        ]
      );
    } else if (mode === 'sales') {
      void exportToCsv(
        'shelfcare-sales-template.csv',
        ['Date', 'Item Name', 'Customer', 'Quantity', 'Payment Method', 'Total Amount'],
        [
          [today, 'Paracetamol 500mg (Panadol)', 'Walk-in Customer', 2, 'Cash', 4000],
          [today, 'Coartem 20/120mg', 'John Mukasa', 1, 'MTN MoMo', 15000],
        ]
      );
    } else {
      void exportToCsv(
        'shelfcare-stock-template.csv',
        ['Item Name', 'Quantity', 'Cost Price', 'Selling Price'],
        [
          ['Benylin Wet Cough Syrup 100ml', 24, 12000, 18000],
          ['Smart Collection Perfume 15ml', 30, 7000, 12000],
        ]
      );
    }
  };

  const addBlankRow = () => {
    if (mode === 'expenses') {
      setExpenseRows((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          selected: true,
          date: defaultDate,
          title: '',
          category: 'Other',
          amount: 0,
          paymentMethod: paymentMethods[0] || 'Cash',
          vendor: '',
        },
      ]);
    } else if (mode === 'sales') {
      setSaleRows((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          selected: true,
          date: defaultDate,
          itemName: '',
          matchedProductId: '',
          quantity: 1,
          amount: 0,
          paymentMethod: paymentMethods[0] || 'Cash',
          customerName: 'Walk-in Customer',
        },
      ]);
    } else {
      setProductRows((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          selected: true,
          name: '',
          category: PRODUCT_CATEGORIES[0],
          unit: 'Pack',
          quantity: 1,
          costPrice: 0,
          sellingPrice: 0,
          barcode: '',
        },
      ]);
    }
  };

  const selectedCount =
    mode === 'expenses'
      ? expenseRows.filter((r) => r.selected && r.title.trim() && r.amount > 0).length
      : mode === 'sales'
      ? saleRows.filter((r) => r.selected && r.itemName.trim() && r.amount > 0).length
      : productRows.filter((r) => r.selected && r.name.trim()).length;

  const handleSaveAll = async () => {
    if (!pharmacy || !user || selectedCount === 0) return;
    setSaving(true);
    const now = new Date().toISOString();
    let count = 0;

    try {
      if (mode === 'expenses') {
        for (const r of expenseRows) {
          if (!r.selected || !r.title.trim() || r.amount <= 0) continue;
          const record: Expense = {
            id: crypto.randomUUID(),
            pharmacyId: pharmacy.id,
            title: r.title.trim(),
            category: r.category,
            amount: r.amount,
            paymentMethod: r.paymentMethod,
            vendor: r.vendor.trim(),
            reference: 'IMPORT',
            notes: 'Imported from written/bulk records',
            incurredAt: new Date(`${r.date || today}T12:00:00`).toISOString(),
            recordedBy: user.fullName,
            updatedAt: now,
            deletedAt: null,
          };
          await saveExpenseOffline(record);
          count++;
        }
      } else if (mode === 'sales') {
        for (const r of saleRows) {
          if (!r.selected || !r.itemName.trim() || r.amount <= 0) continue;
          const matchedProd = activeProducts.find((p) => p.id === r.matchedProductId);
          const qty = Math.max(0.01, Number(r.quantity) || 1);
          const unitCost = matchedProd?.costPrice || 0;
          const unitPrice = Math.round((r.amount / qty) * 100) / 100;
          const costTotal = unitCost * qty;
          const receiptNumber = generateReceiptNumber();
          const soldAt = new Date(`${r.date || today}T12:00:00`).toISOString();

          const item: SaleItem = {
            productId: matchedProd ? matchedProd.id : `hist-${crypto.randomUUID()}`,
            productName: matchedProd ? matchedProd.name : r.itemName.trim(),
            barcode: matchedProd?.barcode || '',
            quantity: qty,
            unitPrice,
            unitCost,
            lineTotal: r.amount,
            lineProfit: r.amount - costTotal,
            note: matchedProd ? undefined : 'Historical record',
          };

          const sale: Sale = {
            id: crypto.randomUUID(),
            pharmacyId: pharmacy.id,
            receiptNumber,
            cashierId: user.id,
            cashierName: user.fullName,
            customerName: r.customerName.trim() || 'Walk-in Customer',
            paymentMethod: r.paymentMethod,
            subtotal: r.amount,
            discount: 0,
            tax: 0,
            total: r.amount,
            costTotal,
            profit: r.amount - costTotal,
            notes: 'Imported from written records',
            items: [item],
            soldAt,
            updatedAt: now,
            deletedAt: null,
          };

          const updatedProducts: Product[] = [];
          const movements: StockMovement[] = [];
          if (matchedProd) {
            const prevQty = matchedProd.quantity;
            const newQty = Math.max(0, Math.round((prevQty - qty) * 1000) / 1000);
            matchedProd.quantity = newQty;
            updatedProducts.push({ ...matchedProd, quantity: newQty, updatedAt: now });
            movements.push({
              id: crypto.randomUUID(),
              pharmacyId: pharmacy.id,
              productId: matchedProd.id,
              productName: matchedProd.name,
              type: 'sale',
              quantityChange: -qty,
              previousQty: prevQty,
              newQty,
              unitCost,
              reason: `Imported sale ${receiptNumber}`,
              createdBy: user.fullName,
              createdAt: soldAt,
              updatedAt: now,
            });
          }

          await recordSaleOffline(sale, updatedProducts, movements);
          count++;
        }
      } else {
        for (const r of productRows) {
          if (!r.selected || !r.name.trim()) continue;
          const record: Product = {
            id: crypto.randomUUID(),
            pharmacyId: pharmacy.id,
            name: r.name.trim(),
            genericName: '',
            sku: '',
            barcode: r.barcode.trim(),
            category: r.category,
            unit: r.unit.trim() || 'Pack',
            costPrice: Math.max(0, Number(r.costPrice) || 0),
            sellingPrice: Math.max(0, Number(r.sellingPrice) || 0),
            quantity: Math.max(0, Number(r.quantity) || 0),
            reorderLevel: 10,
            expiryDate: '',
            batchNumber: '',
            supplier: '',
            isActive: true,
            updatedAt: now,
            deletedAt: null,
          };
          await saveProductOffline(record);
          count++;
        }
      }

      void syncEngine.syncNow();
      setExpenseRows([]);
      setSaleRows([]);
      setProductRows([]);
      setRawText('');
      setPreviewImg(null);
      setSourceFile(null);
      setRotationDeg(0);
      onImported?.(count);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const titleLabel =
    mode === 'expenses'
      ? 'Scan or Import Written Expenses'
      : mode === 'sales'
      ? 'Scan or Import Written Sales'
      : 'Scan Supplier Invoice or Stock List';

  const pastePlaceholder =
    mode === 'expenses'
      ? 'Type or paste one expense per line, e.g.:\nShop rent 180,000 MoMo\n10/12/2026 UMEME electricity 55,000 Airtel\nBoda transport 10,000 cash'
      : mode === 'sales'
      ? 'Type or paste one sale per line, e.g.:\nParacetamol 500mg x2 4000 cash\nCoartem 15,000 MoMo\n11/12/2026 Smart Perfume 15ml 12000 Airtel'
      : 'Type or paste one item per line (Name, Qty, Cost, Selling Price), e.g.:\nBenylin Cough Syrup, 24, 12000, 18000\nClotrimazole Tube, 40, 2500, 5000\nOud Mood Perfume 100ml, 10, 38000, 55000';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={titleLabel}
      subtitle="Bring paper counter books, receipts, supplier invoices, or spreadsheets into ShelfCare in seconds."
      maxWidth="xl"
    >
      <div className="space-y-4">
        {/* Source Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex p-1 rounded-xl bg-[#F2F4F3]">
            {(
              [
                { id: 'photo', label: 'Scan Paper / Photo', icon: Camera },
                { id: 'paste', label: 'Fast Ledger Entry', icon: FileText },
                { id: 'csv', label: 'Upload CSV / Excel', icon: FileSpreadsheet },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSourceTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    sourceTab === t.id ? 'bg-white text-[#11181C] shadow-xs' : 'text-[#5B6561] hover:text-[#11181C]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {mode !== 'products' && (
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-[#5B6561]">Default Date:</label>
              <input
                type="date"
                value={defaultDate}
                onChange={(e) => setDefaultDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:border-brand"
              />
            </div>
          )}
        </div>

        {error && (
          <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
            {error}
          </div>
        )}

        {/* Source Input Panels */}
        {sourceTab === 'photo' && (
          <div className="p-4 rounded-xl bg-[#FAFBFA] border border-dashed border-[#C7D0CC] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#11181C]">
                  Snap a clear photo of a supplier invoice, printed receipt, or neat stock sheet
                </p>
                <p className="text-[11px] text-[#5B6561] mt-0.5">
                  ShelfCare enhances contrast and removes paper lines automatically. Printed lists &amp; neat block print work best; for cursive handwriting use Fast Ledger Entry (or keyboard voice dictation).
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-brand cursor-pointer">
                  <Camera className="w-4 h-4" />
                  Take Photo
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => void handlePhotoSelected(e)}
                    className="hidden"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-white border border-[#E4E7E5] hover:bg-[#F7F8F7] cursor-pointer">
                  <Upload className="w-4 h-4" />
                  Gallery
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handlePhotoSelected(e)}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {ocrProgress !== null && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center gap-2 text-xs text-brand font-medium">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span className="capitalize">{ocrStatus || 'Reading text'}... {ocrProgress}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[#E4E7E5] overflow-hidden">
                  <div className="h-full bg-brand transition-all" style={{ width: `${ocrProgress}%` }} />
                </div>
              </div>
            )}

            {previewImg && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="space-y-2">
                  <img
                    src={previewImg}
                    alt="Cleaned scanned page"
                    className="max-h-48 w-full object-contain rounded-lg border border-[#E4E7E5] bg-white"
                  />
                  {sourceFile && (
                    <button
                      type="button"
                      disabled={ocrProgress !== null}
                      onClick={() => void handleRotateAndRescan()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-[#E4E7E5] hover:bg-[#F7F8F7] disabled:opacity-50"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      Rotate 90° &amp; Re-scan
                    </button>
                  )}
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-[#5B6561]">
                    Recognized Text (editable — fix lines &amp; tap Re-parse)
                  </label>
                  <textarea
                    rows={5}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono-num bg-white border border-[#E4E7E5] rounded-lg focus:outline-none focus:border-brand"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => parseAndLoad(rawText, true)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand-soft text-brand"
                    >
                      Re-parse Text into Table
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {sourceTab === 'paste' && (
          <div className="space-y-2.5">
            <textarea
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={pastePlaceholder}
              className="w-full px-3.5 py-2.5 text-xs font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-xl focus:outline-none focus:bg-white focus:border-brand"
            />
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-[#5B6561]">
                Tip: Works 100% offline. You can write one record per line and convert them all into the table below.
              </p>
              <button
                type="button"
                onClick={() => parseAndLoad(rawText)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-brand shrink-0"
              >
                Convert Lines to Table
              </button>
            </div>
          </div>
        )}

        {sourceTab === 'csv' && (
          <div className="p-4 rounded-xl bg-[#FAFBFA] border border-dashed border-[#C7D0CC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#11181C]">Upload a CSV / Excel-exported file</p>
              <p className="text-[11px] text-[#5B6561] mt-0.5">
                Already have records in Excel or Google Sheets? Save as `.csv` and upload here.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="px-3 py-2 rounded-lg text-xs font-medium bg-white border border-[#E4E7E5] hover:bg-[#F7F8F7]"
              >
                Sample Template
              </button>
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-brand cursor-pointer">
                <Upload className="w-4 h-4" />
                Choose CSV
                <input type="file" accept=".csv,text/csv,text/plain" onChange={(e) => void handleCsvSelected(e)} className="hidden" />
              </label>
            </div>
          </div>
        )}

        {/* Editable Review Table */}
        <div className="border border-[#E4E7E5] rounded-xl overflow-hidden bg-white">
          <div className="flex items-center justify-between px-4 py-2.5 bg-[#FAFBFA] border-b border-[#ECEFEE]">
            <span className="text-xs font-semibold text-[#11181C]">
              Review &amp; Edit Before Saving ({selectedCount} ready)
            </span>
            <button
              type="button"
              onClick={addBlankRow}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-white border border-[#E4E7E5] hover:bg-[#F7F8F7]"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Row
            </button>
          </div>

          <div className="overflow-x-auto max-h-64">
            {mode === 'expenses' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FAFBFA] border-b border-[#ECEFEE] text-[10px] uppercase text-[#5B6561]">
                    <th className="px-3 py-2 w-8" />
                    <th className="px-2 py-2">Date</th>
                    <th className="px-2 py-2">Description</th>
                    <th className="px-2 py-2">Category</th>
                    <th className="px-2 py-2">Paid Via</th>
                    <th className="px-2 py-2 text-right">Amount ({currency})</th>
                    <th className="px-2 py-2 w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F2F1]">
                  {expenseRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-6 text-center text-[#7D8883]">
                        Scan a page, paste lines, upload CSV, or click Add Row to start.
                      </td>
                    </tr>
                  ) : (
                    expenseRows.map((row) => (
                      <tr key={row.id}>
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) =>
                              setExpenseRows((list) =>
                                list.map((r) => (r.id === row.id ? { ...r, selected: e.target.checked } : r))
                              )
                            }
                            className="accent-brand"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="date"
                            value={row.date}
                            onChange={(e) =>
                              setExpenseRows((list) =>
                                list.map((r) => (r.id === row.id ? { ...r, date: e.target.value } : r))
                              )
                            }
                            className="px-2 py-1 border border-[#E4E7E5] rounded bg-[#F7F8F7] w-32"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={row.title}
                            onChange={(e) =>
                              setExpenseRows((list) =>
                                list.map((r) => (r.id === row.id ? { ...r, title: e.target.value } : r))
                              )
                            }
                            className="px-2 py-1 border border-[#E4E7E5] rounded bg-[#F7F8F7] w-44"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <select
                            value={row.category}
                            onChange={(e) =>
                              setExpenseRows((list) =>
                                list.map((r) => (r.id === row.id ? { ...r, category: e.target.value } : r))
                              )
                            }
                            className="px-2 py-1 border border-[#E4E7E5] rounded bg-[#F7F8F7]"
                          >
                            {EXPENSE_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-1.5">
                          <select
                            value={row.paymentMethod}
                            onChange={(e) =>
                              setExpenseRows((list) =>
                                list.map((r) => (r.id === row.id ? { ...r, paymentMethod: e.target.value } : r))
                              )
                            }
                            className="px-2 py-1 border border-[#E4E7E5] rounded bg-[#F7F8F7]"
                          >
                            {paymentMethods.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <input
                            type="number"
                            value={row.amount}
                            onChange={(e) =>
                              setExpenseRows((list) =>
                                list.map((r) => (r.id === row.id ? { ...r, amount: Number(e.target.value) || 0 } : r))
                              )
                            }
                            className="px-2 py-1 border border-[#E4E7E5] rounded bg-[#F7F8F7] w-24 text-right font-mono-num"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <button
                            type="button"
                            onClick={() => setExpenseRows((list) => list.filter((r) => r.id !== row.id))}
                            className="p-1 text-[#7D8883] hover:text-rose-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {mode === 'sales' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FAFBFA] border-b border-[#ECEFEE] text-[10px] uppercase text-[#5B6561]">
                    <th className="px-3 py-2 w-8" />
                    <th className="px-2 py-2">Date</th>
                    <th className="px-2 py-2">Item Sold</th>
                    <th className="px-2 py-2">Qty</th>
                    <th className="px-2 py-2">Payment</th>
                    <th className="px-2 py-2 text-right">Total ({currency})</th>
                    <th className="px-2 py-2 w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F2F1]">
                  {saleRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-6 text-center text-[#7D8883]">
                        Scan a sales book page, paste lines, upload CSV, or click Add Row to start.
                      </td>
                    </tr>
                  ) : (
                    saleRows.map((row) => (
                      <tr key={row.id}>
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) =>
                              setSaleRows((list) =>
                                list.map((r) => (r.id === row.id ? { ...r, selected: e.target.checked } : r))
                              )
                            }
                            className="accent-brand"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="date"
                            value={row.date}
                            onChange={(e) =>
                              setSaleRows((list) =>
                                list.map((r) => (r.id === row.id ? { ...r, date: e.target.value } : r))
                              )
                            }
                            className="px-2 py-1 border border-[#E4E7E5] rounded bg-[#F7F8F7] w-32"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={row.itemName}
                            onChange={(e) =>
                              setSaleRows((list) =>
                                list.map((r) => (r.id === row.id ? { ...r, itemName: e.target.value } : r))
                              )
                            }
                            className="px-2 py-1 border border-[#E4E7E5] rounded bg-[#F7F8F7] w-44"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="number"
                            step="any"
                            value={row.quantity}
                            onChange={(e) =>
                              setSaleRows((list) =>
                                list.map((r) => (r.id === row.id ? { ...r, quantity: Number(e.target.value) || 1 } : r))
                              )
                            }
                            className="px-2 py-1 border border-[#E4E7E5] rounded bg-[#F7F8F7] w-16 font-mono-num"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <select
                            value={row.paymentMethod}
                            onChange={(e) =>
                              setSaleRows((list) =>
                                list.map((r) => (r.id === row.id ? { ...r, paymentMethod: e.target.value } : r))
                              )
                            }
                            className="px-2 py-1 border border-[#E4E7E5] rounded bg-[#F7F8F7]"
                          >
                            {paymentMethods.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <input
                            type="number"
                            value={row.amount}
                            onChange={(e) =>
                              setSaleRows((list) =>
                                list.map((r) => (r.id === row.id ? { ...r, amount: Number(e.target.value) || 0 } : r))
                              )
                            }
                            className="px-2 py-1 border border-[#E4E7E5] rounded bg-[#F7F8F7] w-24 text-right font-mono-num"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <button
                            type="button"
                            onClick={() => setSaleRows((list) => list.filter((r) => r.id !== row.id))}
                            className="p-1 text-[#7D8883] hover:text-rose-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {mode === 'products' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FAFBFA] border-b border-[#ECEFEE] text-[10px] uppercase text-[#5B6561]">
                    <th className="px-3 py-2 w-8" />
                    <th className="px-2 py-2">Item Name</th>
                    <th className="px-2 py-2">Category</th>
                    <th className="px-2 py-2">Qty</th>
                    <th className="px-2 py-2 text-right">Cost</th>
                    <th className="px-2 py-2 text-right">Selling</th>
                    <th className="px-2 py-2 w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F2F1]">
                  {productRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-6 text-center text-[#7D8883]">
                        Scan a supplier invoice, paste lines, upload CSV, or click Add Row to start.
                      </td>
                    </tr>
                  ) : (
                    productRows.map((row) => (
                      <tr key={row.id}>
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) =>
                              setProductRows((list) =>
                                list.map((r) => (r.id === row.id ? { ...r, selected: e.target.checked } : r))
                              )
                            }
                            className="accent-brand"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={row.name}
                            onChange={(e) =>
                              setProductRows((list) =>
                                list.map((r) => (r.id === row.id ? { ...r, name: e.target.value } : r))
                              )
                            }
                            className="px-2 py-1 border border-[#E4E7E5] rounded bg-[#F7F8F7] w-44"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <select
                            value={row.category}
                            onChange={(e) =>
                              setProductRows((list) =>
                                list.map((r) => (r.id === row.id ? { ...r, category: e.target.value } : r))
                              )
                            }
                            className="px-2 py-1 border border-[#E4E7E5] rounded bg-[#F7F8F7]"
                          >
                            {PRODUCT_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="number"
                            step="any"
                            value={row.quantity}
                            onChange={(e) =>
                              setProductRows((list) =>
                                list.map((r) => (r.id === row.id ? { ...r, quantity: Number(e.target.value) || 0 } : r))
                              )
                            }
                            className="px-2 py-1 border border-[#E4E7E5] rounded bg-[#F7F8F7] w-16 font-mono-num"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <input
                            type="number"
                            value={row.costPrice}
                            onChange={(e) =>
                              setProductRows((list) =>
                                list.map((r) => (r.id === row.id ? { ...r, costPrice: Number(e.target.value) || 0 } : r))
                              )
                            }
                            className="px-2 py-1 border border-[#E4E7E5] rounded bg-[#F7F8F7] w-24 text-right font-mono-num"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <input
                            type="number"
                            value={row.sellingPrice}
                            onChange={(e) =>
                              setProductRows((list) =>
                                list.map((r) => (r.id === row.id ? { ...r, sellingPrice: Number(e.target.value) || 0 } : r))
                              )
                            }
                            className="px-2 py-1 border border-[#E4E7E5] rounded bg-[#F7F8F7] w-24 text-right font-mono-num"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <button
                            type="button"
                            onClick={() => setProductRows((list) => list.filter((r) => r.id !== row.id))}
                            className="p-1 text-[#7D8883] hover:text-rose-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#ECEFEE]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium border border-[#E4E7E5] rounded-lg text-[#4B5551]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={selectedCount === 0 || saving}
            onClick={() => void handleSaveAll()}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold text-white bg-brand rounded-lg disabled:opacity-45"
          >
            <Check className="w-4 h-4" />
            {saving ? 'Saving...' : `Import ${selectedCount} Record${selectedCount === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
