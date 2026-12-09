import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { localDb, saveProductOffline } from '../db/localDb';
import { buildStarterProducts } from '../db/starterCatalog';
import {
  ensureOfflineUgandaDemoData,
  UGANDA_DEMO_ADMIN,
  UGANDA_DEMO_OWNER,
} from '../db/offlineSeed';
import { apiRequest, getStoredToken, hasRemoteServer, setStoredToken } from '../sync/apiClient';
import { syncEngine } from '../sync/syncEngine';
import type { PharmacyProfile, SyncState, UserProfile } from '../types';

interface OfflineCredentialRecord {
  email: string;
  salt: string;
  digest: string;
  user: UserProfile;
  pharmacy: PharmacyProfile | null;
}

async function sha256Hex(input: string): Promise<string> {
  if (window.crypto?.subtle) {
    const data = new TextEncoder().encode(input);
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Pure JS fallback when running on non-HTTPS local LAN IP
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

interface RegisterInput {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  pharmacyName: string;
  currency: string;
  accentColor: string;
  paymentMethods: string[];
  address: string;
  licenseNumber: string;
  prefillStarterCatalog?: boolean;
}

interface AuthContextValue {
  user: UserProfile | null;
  pharmacy: PharmacyProfile | null;
  loading: boolean;
  syncState: SyncState;
  login: (email: string, password: string) => Promise<{ offline?: boolean }>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => void;
  updateLocalPharmacy: (pharmacy: PharmacyProfile) => void;
  triggerSync: (full?: boolean) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function applyBrandAccent(color?: string) {
  const accent = color && /^#[0-9A-Fa-f]{6}$/.test(color) ? color : '#0F6E5D';
  document.documentElement.style.setProperty('--brand', accent);
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.setAttribute('content', accent);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [pharmacy, setPharmacy] = useState<PharmacyProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncState, setSyncState] = useState<SyncState>({
    status: navigator.onLine && hasRemoteServer() ? 'idle' : 'offline',
    pendingCount: 0,
    lastSyncedAt: null,
    lastError: null,
  });

  useEffect(() => {
    return syncEngine.subscribe(setSyncState);
  }, []);

  const persistSessionCache = useCallback(async (u: UserProfile, ph: PharmacyProfile | null, rawPassword?: string) => {
    await localDb.meta.put({ key: 'active_user', value: u });
    if (ph) {
      await localDb.pharmacies.put(ph);
      await localDb.meta.put({ key: 'active_pharmacy_id', value: ph.id });
    } else {
      await localDb.meta.delete('active_pharmacy_id');
    }
    if (rawPassword) {
      const salt = crypto.randomUUID();
      const digest = await sha256Hex(`${salt}:${u.email.toLowerCase()}:${rawPassword}`);
      const cred: OfflineCredentialRecord = {
        email: u.email.toLowerCase(),
        salt,
        digest,
        user: u,
        pharmacy: ph,
      };
      await localDb.meta.put({ key: `offline_cred_${u.email.toLowerCase()}`, value: cred });
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const cachedUserMeta = await localDb.meta.get('active_user');
        const cachedPhIdMeta = await localDb.meta.get('active_pharmacy_id');
        const token = getStoredToken();

        if (cachedUserMeta?.value && token) {
          const cachedUser = cachedUserMeta.value as UserProfile;
          let cachedPharmacy: PharmacyProfile | null = null;
          if (typeof cachedPhIdMeta?.value === 'string') {
            cachedPharmacy = (await localDb.pharmacies.get(cachedPhIdMeta.value)) ?? null;
          }
          if (active) {
            setUser(cachedUser);
            setPharmacy(cachedPharmacy);
            applyBrandAccent(cachedPharmacy?.accentColor);
            if (cachedUser.pharmacyId) {
              syncEngine.start(cachedUser.pharmacyId, (updatedPh) => {
                setPharmacy(updatedPh);
                applyBrandAccent(updatedPh.accentColor);
              });
            }
          }

          if (navigator.onLine && hasRemoteServer() && !token.startsWith('offline_')) {
            try {
              const fresh = await apiRequest<{ user: UserProfile; pharmacy: PharmacyProfile | null }>('/api/auth/me');
              if (active) {
                setUser(fresh.user);
                if (fresh.pharmacy) {
                  const localPh = await localDb.pharmacies.get(fresh.pharmacy.id);
                  const latest = localPh && localPh.updatedAt > fresh.pharmacy.updatedAt ? localPh : fresh.pharmacy;
                  setPharmacy(latest);
                  applyBrandAccent(latest.accentColor);
                  await localDb.pharmacies.put(latest);
                }
              }
            } catch (err) {
              if (err instanceof Error && 'status' in err && (err as { status: number }).status === 401) {
                setStoredToken(null);
                await localDb.meta.delete('active_user');
                if (active) {
                  setUser(null);
                  setPharmacy(null);
                }
              }
            }
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void bootstrap();
    return () => {
      active = false;
      syncEngine.stop();
    };
  }, []);

  const login = useCallback(
    async (email: string, password: string): Promise<{ offline?: boolean }> => {
      const normalized = email.trim().toLowerCase();
      try {
        const res = await apiRequest<{ token: string; user: UserProfile; pharmacy: PharmacyProfile | null }>(
          '/api/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({ email: normalized, password }),
          }
        );

        setStoredToken(res.token);
        setUser(res.user);
        setPharmacy(res.pharmacy);
        applyBrandAccent(res.pharmacy?.accentColor);
        await persistSessionCache(res.user, res.pharmacy, password);

        if (res.user.pharmacyId) {
          syncEngine.start(res.user.pharmacyId, (updatedPh) => {
            setPharmacy(updatedPh);
            applyBrandAccent(updatedPh.accentColor);
          });
        }
        return { offline: false };
      } catch (err) {
        const isOfflineErr =
          !navigator.onLine ||
          !hasRemoteServer() ||
          (err instanceof Error && 'status' in err && (err as { status: number }).status === 0);

        if (isOfflineErr) {
          // 1. Check locally cached credentials on this device
          const cached = await localDb.meta.get(`offline_cred_${normalized}`);
          if (cached?.value) {
            const cred = cached.value as OfflineCredentialRecord;
            const check = await sha256Hex(`${cred.salt}:${normalized}:${password}`);
            if (check === cred.digest) {
              const latestPh = cred.pharmacy ? (await localDb.pharmacies.get(cred.pharmacy.id)) ?? cred.pharmacy : null;
              setStoredToken(`offline_${cred.user.id}`);
              setUser(cred.user);
              setPharmacy(latestPh);
              applyBrandAccent(latestPh?.accentColor);
              await localDb.meta.put({ key: 'active_user', value: cred.user });
              if (latestPh) await localDb.meta.put({ key: 'active_pharmacy_id', value: latestPh.id });
              if (cred.user.pharmacyId) {
                syncEngine.start(cred.user.pharmacyId, (updatedPh) => {
                  setPharmacy(updatedPh);
                  applyBrandAccent(updatedPh.accentColor);
                });
              }
              return { offline: true };
            }
          }

          // 2. Built-in Ugandan sample pharmacy & Super Admin offline preview for standalone APK
          if (normalized === 'sarah@ntindapharmacy.ug' && password === 'Pharmacy@2026') {
            const demoPharmacy = await ensureOfflineUgandaDemoData();
            setStoredToken(`offline_${UGANDA_DEMO_OWNER.id}`);
            setUser(UGANDA_DEMO_OWNER);
            setPharmacy(demoPharmacy);
            applyBrandAccent(demoPharmacy.accentColor);
            await persistSessionCache(UGANDA_DEMO_OWNER, demoPharmacy, password);
            syncEngine.start(demoPharmacy.id, (updatedPh) => {
              setPharmacy(updatedPh);
              applyBrandAccent(updatedPh.accentColor);
            });
            return { offline: true };
          }

          if (normalized === 'admin@shelfcare.app' && password === 'Admin@ShelfCare2026') {
            await ensureOfflineUgandaDemoData();
            setStoredToken(`offline_${UGANDA_DEMO_ADMIN.id}`);
            setUser(UGANDA_DEMO_ADMIN);
            setPharmacy(null);
            applyBrandAccent('#0F6E5D');
            await persistSessionCache(UGANDA_DEMO_ADMIN, null, password);
            return { offline: true };
          }

          throw new Error('Incorrect email or password for offline access. Use the test account buttons or register a pharmacy below.');
        }
        throw err;
      }
    },
    [persistSessionCache]
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      try {
        const res = await apiRequest<{ token: string; user: UserProfile; pharmacy: PharmacyProfile }>(
          '/api/auth/register',
          {
            method: 'POST',
            body: JSON.stringify(input),
          }
        );

        setStoredToken(res.token);
        setUser(res.user);
        setPharmacy(res.pharmacy);
        applyBrandAccent(res.pharmacy.accentColor);
        await persistSessionCache(res.user, res.pharmacy, input.password);

        if (res.user.pharmacyId) {
          syncEngine.start(res.user.pharmacyId, (updatedPh) => {
            setPharmacy(updatedPh);
            applyBrandAccent(updatedPh.accentColor);
          });
        }
      } catch (err) {
        const isOfflineErr =
          !navigator.onLine ||
          !hasRemoteServer() ||
          (err instanceof Error && 'status' in err && (err as { status: number }).status === 0);

        if (!isOfflineErr) throw err;

        // Allow creating a real pharmacy offline directly on the phone/device
        const now = new Date().toISOString();
        const pharmacyId = crypto.randomUUID();
        const userId = crypto.randomUUID();

        const newPharmacy: PharmacyProfile = {
          id: pharmacyId,
          name: input.pharmacyName,
          tagline: '',
          phone: input.phone,
          email: input.email.toLowerCase(),
          address: input.address,
          licenseNumber: input.licenseNumber,
          currency: input.currency || 'UGX',
          taxRate: 0,
          receiptFooter: `Thank you for choosing ${input.pharmacyName}.`,
          accentColor: input.accentColor || '#0F6E5D',
          logoData: '',
          paymentMethods: input.paymentMethods.length ? input.paymentMethods : ['Cash', 'MTN MoMo', 'Airtel Money'],
          status: 'active',
          updatedAt: now,
        };

        const newUser: UserProfile = {
          id: userId,
          pharmacyId,
          fullName: input.fullName,
          email: input.email.toLowerCase(),
          phone: input.phone,
          role: 'owner',
          hasPin: false,
        };

        setStoredToken(`offline_${userId}`);
        setUser(newUser);
        setPharmacy(newPharmacy);
        applyBrandAccent(newPharmacy.accentColor);
        await persistSessionCache(newUser, newPharmacy, input.password);

        if (input.prefillStarterCatalog !== false) {
          const starterItems = buildStarterProducts(pharmacyId);
          for (const item of starterItems) {
            await saveProductOffline(item);
          }
        }

        syncEngine.start(pharmacyId, (updatedPh) => {
          setPharmacy(updatedPh);
          applyBrandAccent(updatedPh.accentColor);
        });
      }
    },
    [persistSessionCache]
  );

  const logout = useCallback(() => {
    syncEngine.stop();
    setStoredToken(null);
    void localDb.meta.delete('active_user');
    setUser(null);
    setPharmacy(null);
    applyBrandAccent('#0F6E5D');
  }, []);

  const updateLocalPharmacy = useCallback((updated: PharmacyProfile) => {
    setPharmacy(updated);
    applyBrandAccent(updated.accentColor);
  }, []);

  const triggerSync = useCallback(async (full = false) => {
    return syncEngine.syncNow(full);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        pharmacy,
        loading,
        syncState,
        login,
        register,
        logout,
        updateLocalPharmacy,
        triggerSync,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
