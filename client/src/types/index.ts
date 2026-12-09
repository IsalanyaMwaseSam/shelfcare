export type UserRole = 'super_admin' | 'owner' | 'staff';

export interface UserProfile {
  id: string;
  pharmacyId: string | null;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  hasPin?: boolean;
}

export interface PharmacyProfile {
  id: string;
  name: string;
  tagline: string;
  phone: string;
  email: string;
  address: string;
  licenseNumber: string;
  currency: string;
  taxRate: number;
  receiptFooter: string;
  accentColor: string;
  logoData: string;
  paymentMethods: string[];
  status: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  pharmacyId: string;
  name: string;
  genericName: string;
  sku: string;
  barcode: string;
  category: string;
  unit: string;
  costPrice: number;
  sellingPrice: number;
  quantity: number;
  reorderLevel: number;
  expiryDate: string;
  batchNumber: string;
  supplier: string;
  isActive: boolean;
  updatedAt: string;
  deletedAt: string | null;
}

export interface SaleItem {
  productId: string;
  productName: string;
  barcode: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
  lineTotal: number;
  lineProfit: number;
  note?: string;
}

export interface Sale {
  id: string;
  pharmacyId: string;
  receiptNumber: string;
  cashierId: string;
  cashierName: string;
  customerName: string;
  paymentMethod: string;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  costTotal: number;
  profit: number;
  notes: string;
  items: SaleItem[];
  soldAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Expense {
  id: string;
  pharmacyId: string;
  title: string;
  category: string;
  amount: number;
  paymentMethod: string;
  vendor: string;
  reference: string;
  notes: string;
  incurredAt: string;
  recordedBy: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface StockMovement {
  id: string;
  pharmacyId: string;
  productId: string;
  productName: string;
  type: 'restock' | 'sale' | 'adjustment' | 'expired' | 'return';
  quantityChange: number;
  previousQty: number;
  newQty: number;
  unitCost: number;
  reason: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SyncQueueItem {
  id?: number;
  entityType: 'product' | 'sale' | 'expense' | 'movement' | 'pharmacy';
  entityId: string;
  pharmacyId: string;
  payload: unknown;
  createdAt: string;
}

export interface SyncState {
  status: 'idle' | 'syncing' | 'synced' | 'offline' | 'error';
  pendingCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export type ActiveTab =
  | 'dashboard'
  | 'sales'
  | 'inventory'
  | 'expenses'
  | 'reports'
  | 'settings'
  | 'admin';

export const CURRENCIES = [
  { code: 'UGX', label: 'UGX — Ugandan Shilling' },
  { code: 'KES', label: 'KES — Kenyan Shilling' },
  { code: 'TZS', label: 'TZS — Tanzanian Shilling' },
  { code: 'USD', label: 'USD — US Dollar' },
  { code: 'GBP', label: 'GBP — British Pound' },
  { code: 'EUR', label: 'EUR — Euro' },
  { code: 'RWF', label: 'RWF — Rwandan Franc' },
  { code: 'NGN', label: 'NGN — Nigerian Naira' },
  { code: 'ZAR', label: 'ZAR — South African Rand' },
  { code: 'GHS', label: 'GHS — Ghanaian Cedi' },
];

export const PRODUCT_CATEGORIES = [
  'Painkillers',
  'Cough Syrups',
  'Antifungal & Creams',
  'Capsules & Antibiotics',
  'Antimalarials',
  'Allergy & Cold',
  'Digestive & ORS',
  'Vitamins & Supplements',
  'Perfumes & Fragrances',
  'Skincare & Lotions',
  'Personal Care & Toiletries',
  'Mother & Baby',
  'First Aid & Devices',
  'General Retail',
];

export const EXPENSE_CATEGORIES = [
  'Restocking',
  'Rent',
  'Utilities',
  'Staff Wages',
  'Supplies',
  'Licenses & Permits',
  'Transport',
  'Maintenance',
  'Marketing',
  'Other',
];

export const BRAND_ACCENTS = [
  { name: 'Apothecary Teal', hex: '#0F6E5D' },
  { name: 'Forest Green', hex: '#1B6B44' },
  { name: 'Clinical Blue', hex: '#1D5B8C' },
  { name: 'Deep Indigo', hex: '#3B4C8B' },
  { name: 'Warm Plum', hex: '#7A3B69' },
  { name: 'Terracotta', hex: '#A44A32' },
  { name: 'Slate Charcoal', hex: '#2D3A3A' },
];
