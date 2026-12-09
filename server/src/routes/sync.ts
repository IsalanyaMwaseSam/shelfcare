import { Router } from 'express';
import { z } from 'zod';
import { db, triggerDebouncedR2Backup } from '../db/connection.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { newId, nowIso } from '../utils/security.js';

export const syncRouter = Router();

const productSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(160),
  genericName: z.string().max(160).optional().default(''),
  sku: z.string().max(80).optional().default(''),
  barcode: z.string().max(120).optional().default(''),
  category: z.string().max(80).optional().default('General'),
  unit: z.string().max(50).optional().default('Pack'),
  costPrice: z.number().min(0),
  sellingPrice: z.number().min(0),
  quantity: z.number(),
  reorderLevel: z.number().min(0).optional().default(10),
  expiryDate: z.string().max(40).optional().default(''),
  batchNumber: z.string().max(80).optional().default(''),
  supplier: z.string().max(120).optional().default(''),
  isActive: z.boolean().optional().default(true),
  updatedAt: z.string().min(1),
  deletedAt: z.string().nullable().optional().default(null),
});

const saleItemSchema = z.object({
  productId: z.string(),
  productName: z.string(),
  barcode: z.string().optional().default(''),
  quantity: z.number().positive(),
  unitPrice: z.number().min(0),
  unitCost: z.number().min(0),
  lineTotal: z.number(),
  lineProfit: z.number(),
  note: z.string().max(120).optional(),
});

const saleSchema = z.object({
  id: z.string().min(1),
  receiptNumber: z.string().min(1).max(60),
  cashierId: z.string().optional().default(''),
  cashierName: z.string().max(120).optional().default(''),
  customerName: z.string().max(120).optional().default(''),
  paymentMethod: z.string().max(60).default('Cash'),
  subtotal: z.number(),
  discount: z.number().optional().default(0),
  tax: z.number().optional().default(0),
  total: z.number(),
  costTotal: z.number(),
  profit: z.number(),
  notes: z.string().max(400).optional().default(''),
  items: z.array(saleItemSchema),
  soldAt: z.string().min(1),
  updatedAt: z.string().min(1),
  deletedAt: z.string().nullable().optional().default(null),
});

const expenseSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(160),
  category: z.string().max(80).default('General'),
  amount: z.number().min(0),
  paymentMethod: z.string().max(60).default('Cash'),
  vendor: z.string().max(120).optional().default(''),
  reference: z.string().max(100).optional().default(''),
  notes: z.string().max(400).optional().default(''),
  incurredAt: z.string().min(1),
  recordedBy: z.string().max(120).optional().default(''),
  updatedAt: z.string().min(1),
  deletedAt: z.string().nullable().optional().default(null),
});

const movementSchema = z.object({
  id: z.string().min(1),
  productId: z.string().min(1),
  productName: z.string().min(1).max(160),
  type: z.enum(['restock', 'sale', 'adjustment', 'expired', 'return']),
  quantityChange: z.number(),
  previousQty: z.number(),
  newQty: z.number(),
  unitCost: z.number().min(0).optional().default(0),
  reason: z.string().max(240).optional().default(''),
  createdBy: z.string().max(120).optional().default(''),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

const pharmacyPatchSchema = z.object({
  name: z.string().min(2).max(120),
  tagline: z.string().max(160).optional().default(''),
  phone: z.string().max(40).optional().default(''),
  email: z.string().max(120).optional().default(''),
  address: z.string().max(200).optional().default(''),
  licenseNumber: z.string().max(80).optional().default(''),
  currency: z.string().min(3).max(6).default('KES'),
  taxRate: z.number().min(0).max(50).optional().default(0),
  receiptFooter: z.string().max(240).optional().default(''),
  accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional().default('#0F6E5D'),
  logoData: z.string().max(400_000).optional().default(''),
  paymentMethods: z.array(z.string().min(1).max(40)).min(1),
  updatedAt: z.string().min(1),
});

const pushPayloadSchema = z.object({
  deviceId: z.string().max(100).optional().default('web'),
  products: z.array(productSchema).optional().default([]),
  sales: z.array(saleSchema).optional().default([]),
  expenses: z.array(expenseSchema).optional().default([]),
  stockMovements: z.array(movementSchema).optional().default([]),
  pharmacy: pharmacyPatchSchema.optional(),
});

syncRouter.post('/push', requireAuth, (req: AuthenticatedRequest, res) => {
  const pharmacyId = req.user!.pharmacyId;
  if (!pharmacyId) {
    res.status(400).json({ error: 'Sync is only available for pharmacy accounts.' });
    return;
  }

  const parsed = pushPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid sync payload' });
    return;
  }

  const { deviceId, products, sales, expenses, stockMovements, pharmacy } = parsed.data;
  const serverTime = nowIso();
  let pushedCount = 0;

  try {
    db.exec('BEGIN');

    // Last-Write-Wins (LWW) upsert for products scoped to pharmacyId
    const getProductTs = db.prepare(`SELECT updated_at FROM products WHERE id = ? AND pharmacy_id = ?`);
    const upsertProduct = db.prepare(`
      INSERT INTO products (
        id, pharmacy_id, name, generic_name, sku, barcode, category, unit,
        cost_price, selling_price, quantity, reorder_level, expiry_date,
        batch_number, supplier, is_active, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        generic_name = excluded.generic_name,
        sku = excluded.sku,
        barcode = excluded.barcode,
        category = excluded.category,
        unit = excluded.unit,
        cost_price = excluded.cost_price,
        selling_price = excluded.selling_price,
        quantity = excluded.quantity,
        reorder_level = excluded.reorder_level,
        expiry_date = excluded.expiry_date,
        batch_number = excluded.batch_number,
        supplier = excluded.supplier,
        is_active = excluded.is_active,
        updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at
      WHERE products.pharmacy_id = excluded.pharmacy_id
    `);

    for (const p of products) {
      const existing = getProductTs.get(p.id, pharmacyId) as { updated_at: string } | undefined;
      if (existing && existing.updated_at > p.updatedAt) continue;
      upsertProduct.run(
        p.id, pharmacyId, p.name, p.genericName, p.sku, p.barcode, p.category, p.unit,
        p.costPrice, p.sellingPrice, p.quantity, p.reorderLevel, p.expiryDate,
        p.batchNumber, p.supplier, p.isActive ? 1 : 0, p.updatedAt, p.deletedAt
      );
      pushedCount++;
    }

    const getSaleTs = db.prepare(`SELECT updated_at FROM sales WHERE id = ? AND pharmacy_id = ?`);
    const upsertSale = db.prepare(`
      INSERT INTO sales (
        id, pharmacy_id, receipt_number, cashier_id, cashier_name, customer_name,
        payment_method, subtotal, discount, tax, total, cost_total, profit,
        notes, items_json, sold_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        customer_name = excluded.customer_name,
        payment_method = excluded.payment_method,
        subtotal = excluded.subtotal,
        discount = excluded.discount,
        tax = excluded.tax,
        total = excluded.total,
        cost_total = excluded.cost_total,
        profit = excluded.profit,
        notes = excluded.notes,
        items_json = excluded.items_json,
        updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at
      WHERE sales.pharmacy_id = excluded.pharmacy_id
    `);

    for (const s of sales) {
      const existing = getSaleTs.get(s.id, pharmacyId) as { updated_at: string } | undefined;
      if (existing && existing.updated_at > s.updatedAt) continue;
      upsertSale.run(
        s.id, pharmacyId, s.receiptNumber, s.cashierId || req.user!.userId,
        s.cashierName || req.user!.fullName, s.customerName, s.paymentMethod,
        s.subtotal, s.discount, s.tax, s.total, s.costTotal, s.profit,
        s.notes, JSON.stringify(s.items), s.soldAt, s.updatedAt, s.deletedAt
      );
      pushedCount++;
    }

    const getExpenseTs = db.prepare(`SELECT updated_at FROM expenses WHERE id = ? AND pharmacy_id = ?`);
    const upsertExpense = db.prepare(`
      INSERT INTO expenses (
        id, pharmacy_id, title, category, amount, payment_method, vendor,
        reference, notes, incurred_at, recorded_by, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        category = excluded.category,
        amount = excluded.amount,
        payment_method = excluded.payment_method,
        vendor = excluded.vendor,
        reference = excluded.reference,
        notes = excluded.notes,
        incurred_at = excluded.incurred_at,
        updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at
      WHERE expenses.pharmacy_id = excluded.pharmacy_id
    `);

    for (const e of expenses) {
      const existing = getExpenseTs.get(e.id, pharmacyId) as { updated_at: string } | undefined;
      if (existing && existing.updated_at > e.updatedAt) continue;
      upsertExpense.run(
        e.id, pharmacyId, e.title, e.category, e.amount, e.paymentMethod, e.vendor,
        e.reference, e.notes, e.incurredAt, e.recordedBy || req.user!.fullName, e.updatedAt, e.deletedAt
      );
      pushedCount++;
    }

    const upsertMovement = db.prepare(`
      INSERT OR IGNORE INTO stock_movements (
        id, pharmacy_id, product_id, product_name, type, quantity_change,
        previous_qty, new_qty, unit_cost, reason, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const m of stockMovements) {
      upsertMovement.run(
        m.id, pharmacyId, m.productId, m.productName, m.type, m.quantityChange,
        m.previousQty, m.newQty, m.unitCost, m.reason, m.createdBy || req.user!.fullName, m.createdAt, m.updatedAt
      );
      pushedCount++;
    }

    if (pharmacy && (req.user!.role === 'owner' || req.user!.role === 'super_admin')) {
      const currentPh = db.prepare(`SELECT updated_at FROM pharmacies WHERE id = ?`).get(pharmacyId) as
        | { updated_at: string }
        | undefined;
      if (!currentPh || currentPh.updated_at <= pharmacy.updatedAt) {
        db.prepare(`
          UPDATE pharmacies SET
            name = ?, tagline = ?, phone = ?, email = ?, address = ?, license_number = ?,
            currency = ?, tax_rate = ?, receipt_footer = ?, accent_color = ?,
            logo_data = ?, payment_methods = ?, updated_at = ?
          WHERE id = ?
        `).run(
          pharmacy.name, pharmacy.tagline, pharmacy.phone, pharmacy.email, pharmacy.address,
          pharmacy.licenseNumber, pharmacy.currency, pharmacy.taxRate, pharmacy.receiptFooter,
          pharmacy.accentColor, pharmacy.logoData, JSON.stringify(pharmacy.paymentMethods),
          pharmacy.updatedAt, pharmacyId
        );
        pushedCount++;
      }
    }

    if (pushedCount > 0) {
      db.prepare(`
        INSERT INTO sync_logs (id, pharmacy_id, user_id, user_name, device_id, pushed_count, pulled_count, status, synced_at)
        VALUES (?, ?, ?, ?, ?, ?, 0, 'success', ?)
      `).run(newId(), pharmacyId, req.user!.userId, req.user!.fullName, deviceId, pushedCount, serverTime);
    }

    db.exec('COMMIT');
    if (pushedCount > 0) {
      triggerDebouncedR2Backup();
    }
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Sync failed on server. Your local changes are safe and will retry automatically.' });
    return;
  }

  res.json({ ok: true, pushedCount, serverTime });
});

syncRouter.get('/pull', requireAuth, (req: AuthenticatedRequest, res) => {
  const pharmacyId = req.user!.pharmacyId;
  if (!pharmacyId) {
    res.status(400).json({ error: 'Sync is only available for pharmacy accounts.' });
    return;
  }

  const since = typeof req.query.since === 'string' && req.query.since.length > 0 ? req.query.since : '1970-01-01T00:00:00.000Z';
  const deviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId : 'web';
  const serverTime = nowIso();

  const productRows = db
    .prepare(`SELECT * FROM products WHERE pharmacy_id = ? AND updated_at > ? ORDER BY updated_at ASC`)
    .all(pharmacyId, since) as Array<Record<string, unknown>>;

  const saleRows = db
    .prepare(`SELECT * FROM sales WHERE pharmacy_id = ? AND updated_at > ? ORDER BY updated_at ASC`)
    .all(pharmacyId, since) as Array<Record<string, unknown>>;

  const expenseRows = db
    .prepare(`SELECT * FROM expenses WHERE pharmacy_id = ? AND updated_at > ? ORDER BY updated_at ASC`)
    .all(pharmacyId, since) as Array<Record<string, unknown>>;

  const movementRows = db
    .prepare(`SELECT * FROM stock_movements WHERE pharmacy_id = ? AND updated_at > ? ORDER BY created_at DESC LIMIT 500`)
    .all(pharmacyId, since) as Array<Record<string, unknown>>;

  const pharmacyRow = db.prepare(`SELECT * FROM pharmacies WHERE id = ?`).get(pharmacyId) as Record<string, unknown> | undefined;

  const products = productRows.map((p) => ({
    id: String(p.id),
    pharmacyId: String(p.pharmacy_id),
    name: String(p.name),
    genericName: String(p.generic_name || ''),
    sku: String(p.sku || ''),
    barcode: String(p.barcode || ''),
    category: String(p.category || 'General'),
    unit: String(p.unit || 'Pack'),
    costPrice: Number(p.cost_price || 0),
    sellingPrice: Number(p.selling_price || 0),
    quantity: Number(p.quantity || 0),
    reorderLevel: Number(p.reorder_level || 10),
    expiryDate: String(p.expiry_date || ''),
    batchNumber: String(p.batch_number || ''),
    supplier: String(p.supplier || ''),
    isActive: Boolean(p.is_active),
    updatedAt: String(p.updated_at),
    deletedAt: p.deleted_at ? String(p.deleted_at) : null,
  }));

  const sales = saleRows.map((s) => {
    let items = [];
    try {
      items = JSON.parse(String(s.items_json || '[]'));
    } catch {
      items = [];
    }
    return {
      id: String(s.id),
      pharmacyId: String(s.pharmacy_id),
      receiptNumber: String(s.receipt_number),
      cashierId: String(s.cashier_id || ''),
      cashierName: String(s.cashier_name || ''),
      customerName: String(s.customer_name || ''),
      paymentMethod: String(s.payment_method || 'Cash'),
      subtotal: Number(s.subtotal || 0),
      discount: Number(s.discount || 0),
      tax: Number(s.tax || 0),
      total: Number(s.total || 0),
      costTotal: Number(s.cost_total || 0),
      profit: Number(s.profit || 0),
      notes: String(s.notes || ''),
      items,
      soldAt: String(s.sold_at),
      updatedAt: String(s.updated_at),
      deletedAt: s.deleted_at ? String(s.deleted_at) : null,
    };
  });

  const expenses = expenseRows.map((e) => ({
    id: String(e.id),
    pharmacyId: String(e.pharmacy_id),
    title: String(e.title),
    category: String(e.category || 'General'),
    amount: Number(e.amount || 0),
    paymentMethod: String(e.payment_method || 'Cash'),
    vendor: String(e.vendor || ''),
    reference: String(e.reference || ''),
    notes: String(e.notes || ''),
    incurredAt: String(e.incurred_at),
    recordedBy: String(e.recorded_by || ''),
    updatedAt: String(e.updated_at),
    deletedAt: e.deleted_at ? String(e.deleted_at) : null,
  }));

  const stockMovements = movementRows.map((m) => ({
    id: String(m.id),
    pharmacyId: String(m.pharmacy_id),
    productId: String(m.product_id),
    productName: String(m.product_name),
    type: String(m.type),
    quantityChange: Number(m.quantity_change),
    previousQty: Number(m.previous_qty),
    newQty: Number(m.new_qty),
    unitCost: Number(m.unit_cost || 0),
    reason: String(m.reason || ''),
    createdBy: String(m.created_by || ''),
    createdAt: String(m.created_at),
    updatedAt: String(m.updated_at),
  }));

  let pharmacy = null;
  if (pharmacyRow) {
    let paymentMethods: string[] = ['Cash', 'Mobile Money', 'Card'];
    try {
      paymentMethods = JSON.parse(String(pharmacyRow.payment_methods || '[]'));
    } catch {
      // default
    }
    pharmacy = {
      id: String(pharmacyRow.id),
      name: String(pharmacyRow.name),
      tagline: String(pharmacyRow.tagline || ''),
      phone: String(pharmacyRow.phone || ''),
      email: String(pharmacyRow.email || ''),
      address: String(pharmacyRow.address || ''),
      licenseNumber: String(pharmacyRow.license_number || ''),
      currency: String(pharmacyRow.currency || 'KES'),
      taxRate: Number(pharmacyRow.tax_rate || 0),
      receiptFooter: String(pharmacyRow.receipt_footer || ''),
      accentColor: String(pharmacyRow.accent_color || '#0F6E5D'),
      logoData: String(pharmacyRow.logo_data || ''),
      paymentMethods,
      status: String(pharmacyRow.status || 'active'),
      updatedAt: String(pharmacyRow.updated_at),
    };
  }

  const pulledCount = products.length + sales.length + expenses.length + stockMovements.length;
  if (pulledCount > 0) {
    db.prepare(`
      INSERT INTO sync_logs (id, pharmacy_id, user_id, user_name, device_id, pushed_count, pulled_count, status, synced_at)
      VALUES (?, ?, ?, ?, ?, 0, ?, 'success', ?)
    `).run(newId(), pharmacyId, req.user!.userId, req.user!.fullName, deviceId, pulledCount, serverTime);
  }

  res.json({
    serverTime,
    pharmacy,
    products,
    sales,
    expenses,
    stockMovements,
  });
});
