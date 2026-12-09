import { localDb } from './localDb';
import { UGANDA_STARTER_CATALOG } from './starterCatalog';
import type { Expense, PharmacyProfile, Product, Sale, UserProfile } from '../types';

export const UGANDA_DEMO_PHARMACY_ID = 'ug-ntinda-care-demo-001';
export const UGANDA_DEMO_OWNER_ID = 'ug-sarah-owner-001';
export const UGANDA_DEMO_ADMIN_ID = 'ug-super-admin-001';

export const UGANDA_DEMO_OWNER: UserProfile = {
  id: UGANDA_DEMO_OWNER_ID,
  pharmacyId: UGANDA_DEMO_PHARMACY_ID,
  fullName: 'Sarah Namukasa',
  email: 'sarah@ntindapharmacy.ug',
  phone: '+256 772 418 920',
  role: 'owner',
  hasPin: true,
};

export const UGANDA_DEMO_ADMIN: UserProfile = {
  id: UGANDA_DEMO_ADMIN_ID,
  pharmacyId: null,
  fullName: 'Platform Administrator',
  email: 'admin@shelfcare.app',
  phone: '+256 772 000 001',
  role: 'super_admin',
  hasPin: false,
};

export async function ensureOfflineUgandaDemoData(): Promise<PharmacyProfile> {
  const existing = await localDb.pharmacies.get(UGANDA_DEMO_PHARMACY_ID);
  if (existing) {
    const productCount = await localDb.products.where('pharmacyId').equals(UGANDA_DEMO_PHARMACY_ID).count();
    if (productCount >= 20) return existing;
  }

  const now = new Date().toISOString();
  const pharmacy: PharmacyProfile = {
    id: UGANDA_DEMO_PHARMACY_ID,
    name: 'Ntinda Care Pharmacy & Mart',
    tagline: 'Pharmacy, perfumes, skincare & daily essentials',
    phone: '+256 772 418 920',
    email: 'care@ntindapharmacy.ug',
    address: 'Ntinda Shopping Centre, Plot 14, Kampala',
    licenseNumber: 'NDA-2026-04192',
    currency: 'UGX',
    taxRate: 0,
    receiptFooter: 'Thank you for shopping at Ntinda Care Pharmacy & Mart. Come again soon.',
    accentColor: '#0F6E5D',
    logoData: '',
    paymentMethods: ['Cash', 'MTN MoMo', 'Airtel Money', 'Card', 'Insurance'],
    status: 'active',
    updatedAt: now,
  };

  const products: Product[] = UGANDA_STARTER_CATALOG.map((p, idx) => ({
    id: `ug-cat-${String(idx + 1).padStart(2, '0')}`,
    pharmacyId: UGANDA_DEMO_PHARMACY_ID,
    name: p.name,
    genericName: p.genericName,
    sku: p.sku,
    barcode: p.barcode,
    category: p.category,
    unit: p.unit,
    costPrice: p.costPrice,
    sellingPrice: p.sellingPrice,
    quantity: p.quantity,
    reorderLevel: p.reorderLevel,
    expiryDate: p.expiryDate,
    batchNumber: p.batchNumber,
    supplier: p.supplier,
    isActive: true,
    updatedAt: now,
    deletedAt: null,
  }));

  const sales: Sale[] = [];
  const methods = ['Cash', 'MTN MoMo', 'Airtel Money', 'MTN MoMo', 'Cash', 'Card'];
  const customers = ['Walk-in Customer', 'John Mukasa', 'Prossy Nakato', 'Ronald Kato', 'Brenda Nabwire', 'Denis Ssemakula'];
  const baseDate = new Date();
  let seq = 1001;

  for (let monthsAgo = 8; monthsAgo >= 0; monthsAgo--) {
    const count = monthsAgo === 0 ? 8 : 7;
    for (let s = 0; s < count; s++) {
      const d = new Date(
        baseDate.getFullYear(),
        baseDate.getMonth() - monthsAgo,
        Math.min(26, 2 + s * 3),
        9 + (s % 9),
        12 + s * 5
      );
      if (d > baseDate) d.setTime(baseDate.getTime() - (s + 1) * 3600 * 1000);
      const iso = d.toISOString();

      const p1 = products[(monthsAgo * 5 + s * 2) % products.length];
      const p2 = products[(monthsAgo * 7 + s * 3 + 11) % products.length];
      const q1 = 2 + ((s + monthsAgo) % 4);
      const q2 = 1 + (s % 3);

      const items = [
        {
          productId: p1.id,
          productName: p1.name,
          barcode: p1.barcode,
          quantity: q1,
          unitPrice: p1.sellingPrice,
          unitCost: p1.costPrice,
          lineTotal: p1.sellingPrice * q1,
          lineProfit: (p1.sellingPrice - p1.costPrice) * q1,
        },
        {
          productId: p2.id,
          productName: p2.name,
          barcode: p2.barcode,
          quantity: q2,
          unitPrice: p2.sellingPrice,
          unitCost: p2.costPrice,
          lineTotal: p2.sellingPrice * q2,
          lineProfit: (p2.sellingPrice - p2.costPrice) * q2,
        },
      ];

      const subtotal = items.reduce((acc, i) => acc + i.lineTotal, 0);
      const costTotal = items.reduce((acc, i) => acc + i.unitCost * i.quantity, 0);
      sales.push({
        id: `ug-sale-${monthsAgo}-${s}`,
        pharmacyId: UGANDA_DEMO_PHARMACY_ID,
        receiptNumber: `SC-${seq++}`,
        cashierId: UGANDA_DEMO_OWNER_ID,
        cashierName: 'Sarah Namukasa',
        customerName: customers[(monthsAgo + s) % customers.length],
        paymentMethod: methods[(monthsAgo + s) % methods.length],
        subtotal,
        discount: 0,
        tax: 0,
        total: subtotal,
        costTotal,
        profit: subtotal - costTotal,
        notes: '',
        items,
        soldAt: iso,
        updatedAt: iso,
        deletedAt: null,
      });
    }
  }

  const expenses: Expense[] = [];
  for (let monthsAgo = 8; monthsAgo >= 0; monthsAgo--) {
    const rentDate = new Date(baseDate.getFullYear(), baseDate.getMonth() - monthsAgo, 2, 10, 0).toISOString();
    const utilDate = new Date(baseDate.getFullYear(), baseDate.getMonth() - monthsAgo, 11, 14, 0).toISOString();
    const supDate = new Date(baseDate.getFullYear(), baseDate.getMonth() - monthsAgo, 17, 11, 30).toISOString();

    expenses.push({
      id: `ug-exp-rent-${monthsAgo}`,
      pharmacyId: UGANDA_DEMO_PHARMACY_ID,
      title: 'Shop Monthly Rent (Ntinda)',
      category: 'Rent',
      amount: 180000,
      paymentMethod: 'MTN MoMo',
      vendor: 'Ntinda Plaza Properties',
      reference: `RNT-${9 - monthsAgo}`,
      notes: 'Monthly shop premises rent',
      incurredAt: rentDate,
      recordedBy: 'Sarah Namukasa',
      updatedAt: rentDate,
      deletedAt: null,
    });
    expenses.push({
      id: `ug-exp-util-${monthsAgo}`,
      pharmacyId: UGANDA_DEMO_PHARMACY_ID,
      title: 'UMEME Electricity & NWSC Water',
      category: 'Utilities',
      amount: 55000 + (monthsAgo % 3) * 12000,
      paymentMethod: 'Airtel Money',
      vendor: 'UMEME / NWSC',
      reference: `UTL-${9 - monthsAgo}`,
      notes: 'Shop power & water bill',
      incurredAt: utilDate,
      recordedBy: 'Sarah Namukasa',
      updatedAt: utilDate,
      deletedAt: null,
    });
    if (monthsAgo % 2 === 0) {
      expenses.push({
        id: `ug-exp-sup-${monthsAgo}`,
        pharmacyId: UGANDA_DEMO_PHARMACY_ID,
        title: 'Dispensing Envelopes & Packaging Bags',
        category: 'Supplies',
        amount: 35000,
        paymentMethod: 'Cash',
        vendor: 'Kampala Stationery Hub',
        reference: `SUP-${9 - monthsAgo}`,
        notes: 'Bags, labels & receipt rolls',
        incurredAt: supDate,
        recordedBy: 'Sarah Namukasa',
        updatedAt: supDate,
        deletedAt: null,
      });
    }
  }

  await localDb.transaction('rw', [localDb.pharmacies, localDb.products, localDb.sales, localDb.expenses], async () => {
    await localDb.pharmacies.put(pharmacy);
    await localDb.products.bulkPut(products);
    await localDb.sales.bulkPut(sales);
    await localDb.expenses.bulkPut(expenses);
  });

  return pharmacy;
}
