import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Network } from '@capacitor/network';
import { localDb, getDeviceId } from '../db/localDb';
import { apiRequest, getStoredToken, hasRemoteServer } from './apiClient';
import type {
  Expense,
  PharmacyProfile,
  Product,
  Sale,
  StockMovement,
  SyncState,
} from '../types';

type SyncListener = (state: SyncState) => void;

class SyncEngine {
  private listeners = new Set<SyncListener>();
  private state: SyncState = {
    status: navigator.onLine ? 'idle' : 'offline',
    pendingCount: 0,
    lastSyncedAt: null,
    lastError: null,
  };
  private inFlight = false;
  private intervalId: number | null = null;
  private nativeListeners: PluginListenerHandle[] = [];
  private activePharmacyId: string | null = null;
  private onPharmacyUpdated: ((pharmacy: PharmacyProfile) => void) | null = null;

  subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(partial: Partial<SyncState>) {
    this.state = { ...this.state, ...partial };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  async refreshPendingCount(pharmacyId?: string | null) {
    const pid = pharmacyId ?? this.activePharmacyId;
    if (!pid) {
      this.emit({ pendingCount: 0 });
      return 0;
    }
    const count = await localDb.syncQueue.where('pharmacyId').equals(pid).count();
    this.emit({
      pendingCount: count,
      status: !navigator.onLine ? 'offline' : this.state.status === 'offline' ? 'idle' : this.state.status,
    });
    return count;
  }

  start(pharmacyId: string | null, onPharmacyUpdated?: (pharmacy: PharmacyProfile) => void) {
    this.activePharmacyId = pharmacyId;
    this.onPharmacyUpdated = onPharmacyUpdated ?? null;
    this.stop();

    if (!pharmacyId) return;

    window.addEventListener('online', this.handleOnline);
    window.addEventListener('offline', this.handleOffline);

    if (Capacitor.isNativePlatform()) {
      void Network.addListener('networkStatusChange', (status) => {
        if (status.connected) {
          this.handleOnline();
        } else {
          this.handleOffline();
        }
      }).then((h) => this.nativeListeners.push(h));

      void CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive && navigator.onLine) {
          void this.syncNow();
        }
      }).then((h) => this.nativeListeners.push(h));
    }

    void this.loadLastSyncedAt(pharmacyId);
    void this.syncNow();

    this.intervalId = window.setInterval(() => {
      if (navigator.onLine) {
        void this.syncNow();
      }
    }, 35_000);
  }

  stop() {
    window.removeEventListener('online', this.handleOnline);
    window.removeEventListener('offline', this.handleOffline);
    for (const handle of this.nativeListeners) {
      void handle.remove();
    }
    this.nativeListeners = [];
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  private handleOnline = () => {
    this.emit({ status: 'idle', lastError: null });
    void this.syncNow();
  };

  private handleOffline = () => {
    this.emit({ status: 'offline' });
  };

  private async loadLastSyncedAt(pharmacyId: string) {
    const record = await localDb.meta.get(`lastPull_${pharmacyId}`);
    if (record && typeof record.value === 'string') {
      this.emit({ lastSyncedAt: record.value });
    }
    await this.refreshPendingCount(pharmacyId);
  }

  async syncNow(forceFullPull = false): Promise<boolean> {
    const pharmacyId = this.activePharmacyId;
    const token = getStoredToken();
    if (!pharmacyId || !token) return false;

    const pendingCount = await this.refreshPendingCount(pharmacyId);
    if (!navigator.onLine || !hasRemoteServer() || token.startsWith('offline_')) {
      this.emit({ status: 'offline', pendingCount });
      return false;
    }
    if (this.inFlight) return false;

    this.inFlight = true;
    this.emit({ status: 'syncing', lastError: null });

    try {
      const deviceId = getDeviceId();

      // 1. Push queued local mutations
      const queueItems = await localDb.syncQueue.where('pharmacyId').equals(pharmacyId).toArray();
      if (queueItems.length > 0) {
        const products: Product[] = [];
        const sales: Sale[] = [];
        const expenses: Expense[] = [];
        const stockMovements: StockMovement[] = [];
        let pharmacyPatch: PharmacyProfile | undefined;

        for (const item of queueItems) {
          if (item.entityType === 'product') products.push(item.payload as Product);
          else if (item.entityType === 'sale') sales.push(item.payload as Sale);
          else if (item.entityType === 'expense') expenses.push(item.payload as Expense);
          else if (item.entityType === 'movement') stockMovements.push(item.payload as StockMovement);
          else if (item.entityType === 'pharmacy') pharmacyPatch = item.payload as PharmacyProfile;
        }

        await apiRequest<{ ok: boolean; pushedCount: number; serverTime: string }>('/api/sync/push', {
          method: 'POST',
          body: JSON.stringify({
            deviceId,
            products,
            sales,
            expenses,
            stockMovements,
            pharmacy: pharmacyPatch,
          }),
        });

        const pushedIds = queueItems.map((q) => q.id!).filter((id) => id !== undefined);
        await localDb.syncQueue.bulkDelete(pushedIds);
      }

      // 2. Pull delta changes from server
      const lastPullMeta = forceFullPull ? undefined : await localDb.meta.get(`lastPull_${pharmacyId}`);
      const since = typeof lastPullMeta?.value === 'string' ? lastPullMeta.value : '';

      const pullData = await apiRequest<{
        serverTime: string;
        pharmacy: PharmacyProfile | null;
        products: Product[];
        sales: Sale[];
        expenses: Expense[];
        stockMovements: StockMovement[];
      }>(`/api/sync/pull?since=${encodeURIComponent(since)}&deviceId=${encodeURIComponent(deviceId)}`);

      // Merge pulled records safely into IndexedDB (don't clobber newer unpushed local changes)
      await localDb.transaction(
        'rw',
        [
          localDb.products,
          localDb.sales,
          localDb.expenses,
          localDb.stockMovements,
          localDb.pharmacies,
          localDb.meta,
        ],
        async () => {
          for (const p of pullData.products) {
            const local = await localDb.products.get(p.id);
            if (!local || local.updatedAt <= p.updatedAt) {
              await localDb.products.put(p);
            }
          }
          for (const s of pullData.sales) {
            const local = await localDb.sales.get(s.id);
            if (!local || local.updatedAt <= s.updatedAt) {
              await localDb.sales.put(s);
            }
          }
          for (const e of pullData.expenses) {
            const local = await localDb.expenses.get(e.id);
            if (!local || local.updatedAt <= e.updatedAt) {
              await localDb.expenses.put(e);
            }
          }
          for (const m of pullData.stockMovements) {
            await localDb.stockMovements.put(m);
          }
          if (pullData.pharmacy) {
            const localPh = await localDb.pharmacies.get(pullData.pharmacy.id);
            if (!localPh || localPh.updatedAt <= pullData.pharmacy.updatedAt) {
              await localDb.pharmacies.put(pullData.pharmacy);
            }
          }
          await localDb.meta.put({ key: `lastPull_${pharmacyId}`, value: pullData.serverTime });
        }
      );

      if (pullData.pharmacy && this.onPharmacyUpdated) {
        const latestPharmacy = await localDb.pharmacies.get(pullData.pharmacy.id);
        if (latestPharmacy) {
          this.onPharmacyUpdated(latestPharmacy);
        }
      }

      const remaining = await this.refreshPendingCount(pharmacyId);
      this.emit({
        status: 'synced',
        pendingCount: remaining,
        lastSyncedAt: pullData.serverTime,
        lastError: null,
      });
      return true;
    } catch (err) {
      const remaining = await this.refreshPendingCount(pharmacyId);
      const isNetwork = !navigator.onLine || (err instanceof Error && err.message.includes('offline'));
      this.emit({
        status: isNetwork ? 'offline' : 'error',
        pendingCount: remaining,
        lastError: isNetwork ? null : err instanceof Error ? err.message : 'Sync failed',
      });
      return false;
    } finally {
      this.inFlight = false;
    }
  }
}

export const syncEngine = new SyncEngine();
