import type { DatabaseSync } from 'node:sqlite';

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pharmacies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      tagline TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      address TEXT DEFAULT '',
      license_number TEXT DEFAULT '',
      currency TEXT NOT NULL DEFAULT 'UGX',
      tax_rate REAL NOT NULL DEFAULT 0,
      receipt_footer TEXT DEFAULT 'Thank you for choosing us. Get well soon.',
      accent_color TEXT NOT NULL DEFAULT '#0F6E5D',
      logo_data TEXT DEFAULT '',
      payment_methods TEXT NOT NULL DEFAULT '["Cash","MTN MoMo","Airtel Money","Card"]',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      pharmacy_id TEXT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT DEFAULT '',
      password_hash TEXT NOT NULL,
      pin_hash TEXT,
      role TEXT NOT NULL CHECK(role IN ('super_admin', 'owner', 'staff')),
      is_active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      pharmacy_id TEXT NOT NULL,
      name TEXT NOT NULL,
      generic_name TEXT DEFAULT '',
      sku TEXT DEFAULT '',
      barcode TEXT DEFAULT '',
      category TEXT NOT NULL DEFAULT 'General',
      unit TEXT NOT NULL DEFAULT 'Pack',
      cost_price REAL NOT NULL DEFAULT 0,
      selling_price REAL NOT NULL DEFAULT 0,
      quantity INTEGER NOT NULL DEFAULT 0,
      reorder_level INTEGER NOT NULL DEFAULT 10,
      expiry_date TEXT DEFAULT '',
      batch_number TEXT DEFAULT '',
      supplier TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sales (
      id TEXT PRIMARY KEY,
      pharmacy_id TEXT NOT NULL,
      receipt_number TEXT NOT NULL,
      cashier_id TEXT,
      cashier_name TEXT DEFAULT '',
      customer_name TEXT DEFAULT '',
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      subtotal REAL NOT NULL DEFAULT 0,
      discount REAL NOT NULL DEFAULT 0,
      tax REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL DEFAULT 0,
      cost_total REAL NOT NULL DEFAULT 0,
      profit REAL NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      items_json TEXT NOT NULL DEFAULT '[]',
      sold_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      pharmacy_id TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'General',
      amount REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      vendor TEXT DEFAULT '',
      reference TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      incurred_at TEXT NOT NULL,
      recorded_by TEXT DEFAULT '',
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id TEXT PRIMARY KEY,
      pharmacy_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('restock', 'sale', 'adjustment', 'expired', 'return')),
      quantity_change INTEGER NOT NULL,
      previous_qty INTEGER NOT NULL DEFAULT 0,
      new_qty INTEGER NOT NULL DEFAULT 0,
      unit_cost REAL NOT NULL DEFAULT 0,
      reason TEXT DEFAULT '',
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sync_logs (
      id TEXT PRIMARY KEY,
      pharmacy_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      user_name TEXT DEFAULT '',
      device_id TEXT DEFAULT '',
      pushed_count INTEGER NOT NULL DEFAULT 0,
      pulled_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'success',
      synced_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      pharmacy_id TEXT,
      user_id TEXT,
      user_name TEXT DEFAULT '',
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT DEFAULT '',
      details TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_releases (
      id TEXT PRIMARY KEY,
      platform TEXT NOT NULL DEFAULT 'android',
      version_name TEXT NOT NULL,
      version_code INTEGER NOT NULL,
      download_url TEXT NOT NULL,
      release_notes TEXT DEFAULT '',
      force_update INTEGER NOT NULL DEFAULT 0,
      file_size_bytes INTEGER NOT NULL DEFAULT 0,
      published_by TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_products_pharmacy ON products(pharmacy_id, updated_at);
    CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(pharmacy_id, barcode);
    CREATE INDEX IF NOT EXISTS idx_sales_pharmacy ON sales(pharmacy_id, sold_at);
    CREATE INDEX IF NOT EXISTS idx_sales_updated ON sales(pharmacy_id, updated_at);
    CREATE INDEX IF NOT EXISTS idx_expenses_pharmacy ON expenses(pharmacy_id, incurred_at);
    CREATE INDEX IF NOT EXISTS idx_expenses_updated ON expenses(pharmacy_id, updated_at);
    CREATE INDEX IF NOT EXISTS idx_movements_pharmacy ON stock_movements(pharmacy_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_sync_logs_pharmacy ON sync_logs(pharmacy_id, synced_at);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);
  `);
}
