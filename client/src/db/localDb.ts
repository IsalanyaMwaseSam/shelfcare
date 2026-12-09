import Dexie, { type EntityTable } from 'dexie';
import type {
  Expense,
  PharmacyProfile,
  Product,
  Sale,
  StockMovement,
  SyncQueueItem,
} from '../types';

export interface MetaRecord {
  key: string;
  value: unknown;
}

class ShelfCareLocalDB extends Dexie {
  products!: EntityTable<Product, 'id'>;
  sales!: EntityTable<Sale, 'id'>;
  expenses!: EntityTable<Expense, 'id'>;
  stockMovements!: EntityTable<StockMovement, 'id'>;
  pharmacies!: EntityTable<PharmacyProfile, 'id'>;
  syncQueue!: EntityTable<SyncQueueItem, 'id'>;
  meta!: EntityTable<MetaRecord, 'key'>;

  constructor() {
    super('ShelfCareDB_v1');
    this.version(1).stores({
      products: 'id, pharmacyId, barcode, category, updatedAt, deletedAt',
      sales: 'id, pharmacyId, receiptNumber, soldAt, updatedAt, deletedAt',
      expenses: 'id, pharmacyId, category, incurredAt, updatedAt, deletedAt',
      stockMovements: 'id, pharmacyId, productId, createdAt, updatedAt',
      pharmacies: 'id, updatedAt',
      syncQueue: '++id, [entityType+entityId], pharmacyId, createdAt',
      meta: 'key',
    });
  }
}

export const localDb = new ShelfCareLocalDB();

export function getDeviceId(): string {
  const key = 'shelfcare_device_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = `dev_${crypto.randomUUID().slice(0, 12)}`;
    localStorage.setItem(key, id);
  }
  return id;
}

export async function queueEntityMutation(
  entityType: SyncQueueItem['entityType'],
  entityId: string,
  pharmacyId: string,
  payload: unknown
): Promise<void> {
  // Replace older queued snapshot for the same entity to keep the queue compact
  await localDb.syncQueue
    .where('[entityType+entityId]')
    .equals([entityType, entityId])
    .delete();

  await localDb.syncQueue.add({
    entityType,
    entityId,
    pharmacyId,
    payload,
    createdAt: new Date().toISOString(),
  });
}

export async function saveProductOffline(product: Product): Promise<void> {
  await localDb.transaction('rw', localDb.products, localDb.syncQueue, async () => {
    await localDb.products.put(product);
    await queueEntityMutation('product', product.id, product.pharmacyId, product);
  });
}

export async function recordSaleOffline(
  sale: Sale,
  updatedProducts: Product[],
  movements: StockMovement[]
): Promise<void> {
  await localDb.transaction(
    'rw',
    localDb.sales,
    localDb.products,
    localDb.stockMovements,
    localDb.syncQueue,
    async () => {
      await localDb.sales.put(sale);
      await queueEntityMutation('sale', sale.id, sale.pharmacyId, sale);

      for (const prod of updatedProducts) {
        await localDb.products.put(prod);
        await queueEntityMutation('product', prod.id, prod.pharmacyId, prod);
      }

      for (const mv of movements) {
        await localDb.stockMovements.put(mv);
        await queueEntityMutation('movement', mv.id, mv.pharmacyId, mv);
      }
    }
  );
}

export async function saveExpenseOffline(expense: Expense): Promise<void> {
  await localDb.transaction('rw', localDb.expenses, localDb.syncQueue, async () => {
    await localDb.expenses.put(expense);
    await queueEntityMutation('expense', expense.id, expense.pharmacyId, expense);
  });
}

export async function adjustStockOffline(
  product: Product,
  movement: StockMovement,
  optionalExpense?: Expense
): Promise<void> {
  await localDb.transaction(
    'rw',
    localDb.products,
    localDb.stockMovements,
    localDb.expenses,
    localDb.syncQueue,
    async () => {
      await localDb.products.put(product);
      await queueEntityMutation('product', product.id, product.pharmacyId, product);

      await localDb.stockMovements.put(movement);
      await queueEntityMutation('movement', movement.id, movement.pharmacyId, movement);

      if (optionalExpense) {
        await localDb.expenses.put(optionalExpense);
        await queueEntityMutation('expense', optionalExpense.id, optionalExpense.pharmacyId, optionalExpense);
      }
    }
  );
}

export async function savePharmacyBrandingOffline(pharmacy: PharmacyProfile): Promise<void> {
  await localDb.transaction('rw', localDb.pharmacies, localDb.syncQueue, async () => {
    await localDb.pharmacies.put(pharmacy);
    await queueEntityMutation('pharmacy', pharmacy.id, pharmacy.id, pharmacy);
  });
}
