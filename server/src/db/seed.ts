import { db } from './connection.js';
import { UGANDA_STARTER_CATALOG } from './starterCatalog.js';
import { hashSecret, newId, nowIso } from '../utils/security.js';

export function insertStarterCatalogForPharmacy(pharmacyId: string, now = nowIso()): Array<{ id: string; name: string; barcode: string; cost: number; price: number }> {
  const inserted: Array<{ id: string; name: string; barcode: string; cost: number; price: number }> = [];
  const insertProduct = db.prepare(`
    INSERT INTO products (
      id, pharmacy_id, name, generic_name, sku, barcode, category, unit,
      cost_price, selling_price, quantity, reorder_level, expiry_date,
      batch_number, supplier, is_active, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  for (const p of UGANDA_STARTER_CATALOG) {
    const pid = newId();
    insertProduct.run(
      pid, pharmacyId, p.name, p.genericName, p.sku, p.barcode, p.category, p.unit,
      p.costPrice, p.sellingPrice, p.quantity, p.reorderLevel, p.expiryDate,
      p.batchNumber, p.supplier, now
    );
    inserted.push({ id: pid, name: p.name, barcode: p.barcode, cost: p.costPrice, price: p.sellingPrice });
  }
  return inserted;
}

export function seedInitialData(): void {
  const existingAdmin = db.prepare(`SELECT id FROM users WHERE role = 'super_admin' LIMIT 1`).get();
  const now = nowIso();

  if (!existingAdmin) {
    const adminId = newId();
    db.prepare(`
      INSERT INTO users (id, pharmacy_id, full_name, email, phone, password_hash, role, is_active, created_at, updated_at)
      VALUES (?, NULL, ?, ?, ?, ?, 'super_admin', 1, ?, ?)
    `).run(
      adminId,
      'Platform Administrator',
      'admin@shelfcare.app',
      '+256772000001',
      hashSecret('Admin@ShelfCare2026'),
      now,
      now
    );
  }

  const existingPharmacy = db.prepare(`SELECT id FROM pharmacies LIMIT 1`).get();
  if (existingPharmacy) return;

  const pharmacyId = newId();
  const ownerId = newId();

  db.prepare(`
    INSERT INTO pharmacies (
      id, name, tagline, phone, email, address, license_number,
      currency, tax_rate, receipt_footer, accent_color, logo_data,
      payment_methods, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
  `).run(
    pharmacyId,
    'Ntinda Care Pharmacy & Mart',
    'Pharmacy, perfumes, skincare & daily essentials',
    '+256 772 418 920',
    'care@ntindapharmacy.ug',
    'Ntinda Shopping Centre, Plot 14, Kampala',
    'NDA-2026-04192',
    'UGX',
    0,
    'Thank you for shopping at Ntinda Care Pharmacy & Mart. Come again soon.',
    '#0F6E5D',
    '',
    JSON.stringify(['Cash', 'MTN MoMo', 'Airtel Money', 'Card', 'Insurance']),
    now,
    now
  );

  db.prepare(`
    INSERT INTO users (id, pharmacy_id, full_name, email, phone, password_hash, pin_hash, role, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'owner', 1, ?, ?)
  `).run(
    ownerId,
    pharmacyId,
    'Sarah Namukasa',
    'sarah@ntindapharmacy.ug',
    '+256 772 418 920',
    hashSecret('Pharmacy@2026'),
    hashSecret('1234'),
    now,
    now
  );

  const insertedProducts = insertStarterCatalogForPharmacy(pharmacyId, now);

  // Seed 9 months of mixed Ugandan pharmacy + perfume/retail sales (UGX)
  const insertSale = db.prepare(`
    INSERT INTO sales (
      id, pharmacy_id, receipt_number, cashier_id, cashier_name, customer_name,
      payment_method, subtotal, discount, tax, total, cost_total, profit,
      notes, items_json, sold_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const methods = ['Cash', 'MTN MoMo', 'Airtel Money', 'MTN MoMo', 'Cash', 'Card'];
  const customers = ['Walk-in Customer', 'John Mukasa', 'Prossy Nakato', 'Ronald Kato', 'Brenda Nabwire', 'Denis Ssemakula'];
  const baseDate = new Date();
  let receiptSeq = 1001;

  for (let monthsAgo = 8; monthsAgo >= 0; monthsAgo--) {
    const salesCount = monthsAgo === 0 ? 8 : 7;
    for (let s = 0; s < salesCount; s++) {
      const d = new Date(
        baseDate.getFullYear(),
        baseDate.getMonth() - monthsAgo,
        Math.min(26, 2 + s * 3),
        9 + (s % 9),
        12 + s * 5
      );
      if (d > baseDate) d.setTime(baseDate.getTime() - (s + 1) * 3600 * 1000);
      const iso = d.toISOString();

      const p1 = insertedProducts[(monthsAgo * 5 + s * 2) % insertedProducts.length];
      const p2 = insertedProducts[(monthsAgo * 7 + s * 3 + 11) % insertedProducts.length];
      const q1 = 2 + ((s + monthsAgo) % 4);
      const q2 = 1 + (s % 3);

      const items = [
        {
          productId: p1.id,
          productName: p1.name,
          barcode: p1.barcode,
          quantity: q1,
          unitPrice: p1.price,
          unitCost: p1.cost,
          lineTotal: p1.price * q1,
          lineProfit: (p1.price - p1.cost) * q1,
        },
        {
          productId: p2.id,
          productName: p2.name,
          barcode: p2.barcode,
          quantity: q2,
          unitPrice: p2.price,
          unitCost: p2.cost,
          lineTotal: p2.price * q2,
          lineProfit: (p2.price - p2.cost) * q2,
        },
      ];

      const subtotal = items.reduce((acc, i) => acc + i.lineTotal, 0);
      const costTotal = items.reduce((acc, i) => acc + i.unitCost * i.quantity, 0);
      const profit = subtotal - costTotal;

      insertSale.run(
        newId(),
        pharmacyId,
        `SC-${receiptSeq++}`,
        ownerId,
        'Sarah Namukasa',
        customers[(monthsAgo + s) % customers.length],
        methods[(monthsAgo + s) % methods.length],
        subtotal,
        0,
        0,
        subtotal,
        costTotal,
        profit,
        '',
        JSON.stringify(items),
        iso,
        iso
      );
    }
  }

  const insertExpense = db.prepare(`
    INSERT INTO expenses (
      id, pharmacy_id, title, category, amount, payment_method, vendor,
      reference, notes, incurred_at, recorded_by, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (let monthsAgo = 8; monthsAgo >= 0; monthsAgo--) {
    const rentDate = new Date(baseDate.getFullYear(), baseDate.getMonth() - monthsAgo, 2, 10, 0).toISOString();
    const utilDate = new Date(baseDate.getFullYear(), baseDate.getMonth() - monthsAgo, 11, 14, 0).toISOString();
    const supDate = new Date(baseDate.getFullYear(), baseDate.getMonth() - monthsAgo, 17, 11, 30).toISOString();

    insertExpense.run(
      newId(), pharmacyId, 'Shop Monthly Rent (Ntinda)', 'Rent', 180000, 'MTN MoMo',
      'Ntinda Plaza Properties', `RNT-${9 - monthsAgo}`, 'Monthly shop premises rent', rentDate, 'Sarah Namukasa', rentDate
    );
    insertExpense.run(
      newId(), pharmacyId, 'UMEME Electricity & NWSC Water', 'Utilities', 55000 + (monthsAgo % 3) * 12000, 'Airtel Money',
      'UMEME / NWSC', `UTL-${9 - monthsAgo}`, 'Shop power & water bill', utilDate, 'Sarah Namukasa', utilDate
    );
    if (monthsAgo % 2 === 0) {
      insertExpense.run(
        newId(), pharmacyId, 'Dispensing Envelopes & Packaging Bags', 'Supplies', 35000, 'Cash',
        'Kampala Stationery Hub', `SUP-${9 - monthsAgo}`, 'Bags, labels & receipt rolls', supDate, 'Sarah Namukasa', supDate
      );
    }
  }
}
