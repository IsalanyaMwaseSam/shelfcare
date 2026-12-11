import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  Download,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { localDb } from '../db/localDb';
import { apiRequest, getApiUrl, getConfiguredApiBase, getStoredToken, hasRemoteServer } from '../sync/apiClient';
import { useAuth } from '../context/AuthContext';
import { APP_VERSION_CODE, APP_VERSION_NAME } from '../config/appVersion';
import type { AppReleaseInfo } from '../components/UpdatePrompt';
import { DataTable, type Column } from '../components/DataTable';
import { Modal } from '../components/Modal';
import { CURRENCIES } from '../types';
import { formatDateTime, formatMoney } from '../utils/format';

interface AdminPharmacy {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  licenseNumber: string;
  currency: string;
  accentColor: string;
  status: string;
  userCount: number;
  productCount: number;
  salesCount: number;
  salesVolume: number;
  lastSyncedAt: string | null;
  createdAt: string;
}

interface AdminUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: string;
  isActive: boolean;
  pharmacyName: string;
  lastLoginAt: string | null;
  createdAt: string;
}

interface SyncLogRow {
  id: string;
  pharmacyName: string;
  userName: string;
  deviceId: string;
  pushedCount: number;
  pulledCount: number;
  status: string;
  syncedAt: string;
}

interface AuditLogRow {
  id: string;
  pharmacyName: string;
  userName: string;
  action: string;
  entityType: string;
  details: string;
  createdAt: string;
}

interface OverviewResponse {
  metrics: {
    totalPharmacies: number;
    activePharmacies: number;
    totalUsers: number;
    totalSalesCount: number;
    totalProductsCount: number;
    totalSyncs: number;
  };
  pharmacies: AdminPharmacy[];
  users: AdminUser[];
  syncLogs: SyncLogRow[];
  auditLogs: AuditLogRow[];
}

export function SuperAdminPage() {
  const { logout } = useAuth();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [tab, setTab] = useState<'pharmacies' | 'users' | 'sync' | 'audit' | 'releases'>('pharmacies');
  const [releases, setReleases] = useState<AppReleaseInfo[]>([]);
  const [releaseForm, setReleaseForm] = useState({
    versionName: APP_VERSION_NAME,
    versionCode: String(APP_VERSION_CODE + 1),
    downloadUrl: '',
    releaseNotes: '',
    forceUpdate: false,
    fileSizeBytes: 0,
  });
  const [uploadingApk, setUploadingApk] = useState(false);
  const [releaseMsg, setReleaseMsg] = useState<string | null>(null);

  // Onboard new pharmacy modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    pharmacyName: '',
    ownerName: '',
    ownerEmail: '',
    ownerPhone: '',
    ownerPassword: '',
    currency: 'UGX',
    address: '',
    licenseNumber: '',
  });

  // Reset password modal
  const [resetUser, setResetUser] = useState<AdminUser | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    setSessionExpired(false);
    try {
      const [res, relRes] = await Promise.all([
        apiRequest<OverviewResponse>('/api/admin/overview'),
        apiRequest<{ releases: AppReleaseInfo[] }>('/api/releases').catch(() => ({ releases: [] })),
      ]);
      setData(res);
      setReleases(relRes.releases);
      if (relRes.releases.length > 0) {
        const nextCode = relRes.releases[0].versionCode + 1;
        setReleaseForm((f) => ({ ...f, versionCode: String(nextCode) }));
      }
    } catch (err) {
      const status = err instanceof Error && 'status' in err ? (err as { status: number }).status : 0;
      if (status === 401 || status === 403) {
        setSessionExpired(true);
        setError('Your admin session expired or was created offline. Tap "Sign out & sign in" to connect to your live cloud pharmacies.');
        setLoading(false);
        return;
      }
      if (hasRemoteServer()) {
        const serverLabel = getConfiguredApiBase() || window.location.origin;
        setError(
          `Could not reach ${serverLabel}. If your Render server was sleeping, wait a few seconds and tap Refresh.`
        );
        setLoading(false);
        return;
      }

      // Standalone local fallback only when no remote server URL exists
      const [localPharmacies, localProducts, localSales] = await Promise.all([
        localDb.pharmacies.toArray(),
        localDb.products.toArray(),
        localDb.sales.toArray(),
      ]);
      const activeProducts = localProducts.filter((p) => !p.deletedAt);
      const activeSales = localSales.filter((s) => !s.deletedAt);

      setData({
        metrics: {
          totalPharmacies: localPharmacies.length,
          activePharmacies: localPharmacies.filter((p) => p.status === 'active').length,
          totalUsers: localPharmacies.length,
          totalSalesCount: activeSales.length,
          totalProductsCount: activeProducts.length,
          totalSyncs: 0,
        },
        pharmacies: localPharmacies.map((p) => {
          const pSales = activeSales.filter((s) => s.pharmacyId === p.id);
          const pProds = activeProducts.filter((pr) => pr.pharmacyId === p.id);
          return {
            id: p.id,
            name: p.name,
            phone: p.phone,
            email: p.email,
            address: p.address,
            licenseNumber: p.licenseNumber,
            currency: p.currency,
            accentColor: p.accentColor,
            status: p.status,
            userCount: 1,
            productCount: pProds.length,
            salesCount: pSales.length,
            salesVolume: pSales.reduce((acc, s) => acc + s.total, 0),
            lastSyncedAt: null,
            createdAt: p.updatedAt,
          };
        }),
        users: [],
        syncLogs: [],
        auditLogs: [],
      });
      setError('No sync server URL configured on this build.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleTogglePharmacy = async (p: AdminPharmacy) => {
    const nextStatus = p.status === 'active' ? 'suspended' : 'active';
    await apiRequest(`/api/admin/pharmacies/${p.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    await loadOverview();
  };

  const handleToggleUser = async (u: AdminUser) => {
    await apiRequest(`/api/admin/users/${u.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    await loadOverview();
  };

  const handleCreatePharmacy = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/pharmacies', {
        method: 'POST',
        body: JSON.stringify(createForm),
      });
      setCreateOpen(false);
      setCreateForm({
        pharmacyName: '',
        ownerName: '',
        ownerEmail: '',
        ownerPhone: '',
        ownerPassword: '',
        currency: 'KES',
        address: '',
        licenseNumber: '',
      });
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create pharmacy');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    await apiRequest(`/api/admin/users/${resetUser.id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    });
    setResetUser(null);
    setNewPassword('');
    await loadOverview();
  };

  const handleApkFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingApk(true);
    setReleaseMsg(null);
    setError(null);
    try {
      const token = getStoredToken();
      const response = await fetch(getApiUrl('/api/releases/upload-apk'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'x-filename': file.name,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: file,
      });
      const json = (await response.json()) as { downloadUrl?: string; fileSizeBytes?: number; error?: string };
      if (!response.ok || !json.downloadUrl) {
        throw new Error(json.error || 'APK upload failed');
      }
      const matchedVersion = /v?(\d+\.\d+\.\d+)/i.exec(file.name)?.[1];
      setReleaseForm((f) => ({
        ...f,
        ...(matchedVersion ? { versionName: matchedVersion } : {}),
        downloadUrl: json.downloadUrl!,
        fileSizeBytes: json.fileSizeBytes || file.size,
      }));
      setReleaseMsg(`Uploaded ${file.name} (${(file.size / (1024 * 1024)).toFixed(2)} MB) to Cloudflare R2.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload APK');
    } finally {
      setUploadingApk(false);
    }
  };

  const handlePublishRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setReleaseMsg(null);
    try {
      await apiRequest('/api/releases', {
        method: 'POST',
        body: JSON.stringify({
          platform: 'android',
          versionName: releaseForm.versionName.trim(),
          versionCode: parseInt(releaseForm.versionCode, 10) || 2,
          downloadUrl: releaseForm.downloadUrl.trim(),
          releaseNotes: releaseForm.releaseNotes.trim(),
          forceUpdate: releaseForm.forceUpdate,
          fileSizeBytes: releaseForm.fileSizeBytes,
        }),
      });
      setReleaseForm((f) => ({
        ...f,
        versionName: '',
        downloadUrl: '',
        releaseNotes: '',
        forceUpdate: false,
        fileSizeBytes: 0,
      }));
      setReleaseMsg('New APK version published. Users will be prompted automatically when they sign in or open the app.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish release');
    }
  };

  const handleDeleteRelease = async (id: string) => {
    await apiRequest(`/api/releases/${id}`, { method: 'DELETE' });
    await loadOverview();
  };

  const pharmacyColumns: Column<AdminPharmacy>[] = [
    {
      key: 'name',
      header: 'Pharmacy',
      sortValue: (p) => p.name.toLowerCase(),
      render: (p) => (
        <div className="flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.accentColor }} />
          <div>
            <p className="text-xs sm:text-sm font-semibold text-[#11181C]">{p.name}</p>
            <p className="text-[11px] text-[#5B6561]">{p.email || p.phone || p.address || '—'}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (p) => (
        <span
          className={`inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold capitalize ${
            p.status === 'active'
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              : 'bg-rose-50 text-rose-700 border border-rose-200'
          }`}
        >
          {p.status}
        </span>
      ),
    },
    {
      key: 'counts',
      header: 'Users / Stock',
      align: 'right',
      render: (p) => (
        <span className="font-mono-num text-xs text-[#5B6561]">
          {p.userCount} users · {p.productCount} items
        </span>
      ),
    },
    {
      key: 'sales',
      header: 'Sales Recorded',
      align: 'right',
      sortValue: (p) => p.salesVolume,
      render: (p) => (
        <div className="text-right">
          <p className="font-mono-num text-xs font-semibold text-[#11181C]">
            {formatMoney(p.salesVolume, p.currency)}
          </p>
          <p className="text-[10px] text-[#7D8883]">{p.salesCount} receipts</p>
        </div>
      ),
    },
    {
      key: 'lastSync',
      header: 'Last Sync',
      render: (p) => <span className="text-xs text-[#5B6561]">{p.lastSyncedAt ? formatDateTime(p.lastSyncedAt) : 'Never'}</span>,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (p) => (
        <button
          type="button"
          onClick={() => void handleTogglePharmacy(p)}
          className={`px-3 py-1 rounded-lg text-xs font-medium border ${
            p.status === 'active'
              ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
              : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
          }`}
        >
          {p.status === 'active' ? 'Suspend' : 'Activate'}
        </button>
      ),
    },
  ];

  const userColumns: Column<AdminUser>[] = [
    {
      key: 'fullName',
      header: 'User',
      sortValue: (u) => u.fullName.toLowerCase(),
      render: (u) => (
        <div>
          <p className="text-xs sm:text-sm font-semibold text-[#11181C]">{u.fullName}</p>
          <p className="text-[11px] text-[#5B6561]">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'pharmacyName',
      header: 'Pharmacy',
      render: (u) => <span className="text-xs text-[#3B4440]">{u.pharmacyName}</span>,
    },
    {
      key: 'role',
      header: 'Role',
      render: (u) => (
        <span className="inline-flex px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#F1F3F2] text-[#3B4440] capitalize">
          {u.role.replace('_', ' ')}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (u) => (
        <span
          className={`inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold ${
            u.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
          }`}
        >
          {u.isActive ? 'Active' : 'Disabled'}
        </span>
      ),
    },
    {
      key: 'lastLogin',
      header: 'Last Sign-in',
      render: (u) => <span className="text-xs text-[#5B6561]">{formatDateTime(u.lastLoginAt)}</span>,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (u) =>
        u.role !== 'super_admin' ? (
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setResetUser(u)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-[#E4E7E5] hover:bg-[#F7F8F7]"
            >
              <KeyRound className="w-3 h-3" />
              Reset PW
            </button>
            <button
              type="button"
              onClick={() => void handleToggleUser(u)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium border ${
                u.isActive ? 'border-rose-200 text-rose-700' : 'border-emerald-200 text-emerald-700'
              }`}
            >
              {u.isActive ? 'Disable' : 'Enable'}
            </button>
          </div>
        ) : null,
    },
  ];

  const syncColumns: Column<SyncLogRow>[] = [
    { key: 'syncedAt', header: 'Time', render: (l) => <span className="text-xs text-[#5B6561]">{formatDateTime(l.syncedAt)}</span> },
    { key: 'pharmacy', header: 'Pharmacy', render: (l) => <span className="text-xs font-semibold text-[#11181C]">{l.pharmacyName}</span> },
    { key: 'user', header: 'User', render: (l) => <span className="text-xs text-[#3B4440]">{l.userName || '—'}</span> },
    { key: 'device', header: 'Device', render: (l) => <span className="font-mono-num text-xs text-[#5B6561]">{l.deviceId}</span> },
    { key: 'counts', header: 'Pushed / Pulled', align: 'right', render: (l) => <span className="font-mono-num text-xs text-[#11181C]">{l.pushedCount} up · {l.pulledCount} down</span> },
  ];

  const auditColumns: Column<AuditLogRow>[] = [
    { key: 'createdAt', header: 'Time', render: (a) => <span className="text-xs text-[#5B6561]">{formatDateTime(a.createdAt)}</span> },
    { key: 'pharmacy', header: 'Pharmacy', render: (a) => <span className="text-xs font-medium text-[#11181C]">{a.pharmacyName}</span> },
    { key: 'user', header: 'Actor', render: (a) => <span className="text-xs text-[#3B4440]">{a.userName || 'System'}</span> },
    { key: 'action', header: 'Event', render: (a) => <span className="font-mono-num text-xs text-brand">{a.action}</span> },
    { key: 'details', header: 'Details', render: (a) => <span className="text-xs text-[#5B6561]">{a.details}</span> },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#11181C] tracking-tight">Platform Admin Console</h2>
          <p className="text-sm text-[#5B6561]">Onboard pharmacies, manage user access, and monitor offline sync health.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-white border border-[#E4E7E5] hover:bg-[#F7F8F7]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-brand"
          >
            <Plus className="w-4 h-4" />
            Onboard Pharmacy
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span>{error}</span>
          {sessionExpired && (
            <button
              type="button"
              onClick={logout}
              className="px-3 py-1.5 rounded-lg bg-rose-700 text-white font-semibold shrink-0 self-start sm:self-auto"
            >
              Sign out &amp; sign in
            </button>
          )}
        </div>
      )}

      {/* Platform KPIs */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E4E7E5] rounded-xl p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5B6561]">Pharmacies</span>
              <Building2 className="w-4 h-4 text-brand" />
            </div>
            <p className="text-2xl font-bold font-mono-num text-[#11181C] mt-1.5">{data.metrics.totalPharmacies}</p>
            <p className="text-xs text-[#5B6561]">{data.metrics.activePharmacies} active</p>
          </div>
          <div className="bg-white border border-[#E4E7E5] rounded-xl p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5B6561]">Pharmacy Users</span>
              <Users className="w-4 h-4 text-sky-700" />
            </div>
            <p className="text-2xl font-bold font-mono-num text-[#11181C] mt-1.5">{data.metrics.totalUsers}</p>
            <p className="text-xs text-[#5B6561]">Owners &amp; counter staff</p>
          </div>
          <div className="bg-white border border-[#E4E7E5] rounded-xl p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5B6561]">Receipts Synced</span>
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
            </div>
            <p className="text-2xl font-bold font-mono-num text-[#11181C] mt-1.5">{data.metrics.totalSalesCount}</p>
            <p className="text-xs text-[#5B6561]">{data.metrics.totalProductsCount} tracked SKUs</p>
          </div>
          <div className="bg-white border border-[#E4E7E5] rounded-xl p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5B6561]">Sync Sessions</span>
              <Activity className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-2xl font-bold font-mono-num text-[#11181C] mt-1.5">{data.metrics.totalSyncs}</p>
            <p className="text-xs text-[#5B6561]">Offline-to-cloud syncs</p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'pharmacies', label: `Pharmacies (${data?.pharmacies.length ?? 0})` },
            { id: 'users', label: `Users (${data?.users.length ?? 0})` },
            { id: 'releases', label: `App Updates (${releases.length})` },
            { id: 'sync', label: 'Sync Logs' },
            { id: 'audit', label: 'Audit Trail' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap ${
              tab === t.id
                ? 'bg-brand text-white border-brand'
                : 'bg-white border-[#E4E7E5] text-[#5B6561] hover:text-[#11181C]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {data && tab === 'pharmacies' && (
        <DataTable
          data={data.pharmacies}
          columns={pharmacyColumns}
          rowKey={(p) => p.id}
          searchPlaceholder="Search pharmacy name, email, or address..."
          searchFilter={(p, q) =>
            p.name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q) || p.address.toLowerCase().includes(q)
          }
        />
      )}

      {data && tab === 'users' && (
        <DataTable
          data={data.users}
          columns={userColumns}
          rowKey={(u) => u.id}
          searchPlaceholder="Search user name, email, or pharmacy..."
          searchFilter={(u, q) =>
            u.fullName.toLowerCase().includes(q) ||
            u.email.toLowerCase().includes(q) ||
            u.pharmacyName.toLowerCase().includes(q)
          }
        />
      )}

      {data && tab === 'sync' && (
        <DataTable
          data={data.syncLogs}
          columns={syncColumns}
          rowKey={(l) => l.id}
          emptyTitle="No sync events yet"
          emptyDescription="Device sync sessions will appear here automatically."
        />
      )}

      {data && tab === 'audit' && (
        <DataTable
          data={data.auditLogs}
          columns={auditColumns}
          rowKey={(a) => a.id}
          searchPlaceholder="Search action, user, or pharmacy..."
          searchFilter={(a, q) =>
            a.action.toLowerCase().includes(q) ||
            a.details.toLowerCase().includes(q) ||
            a.userName.toLowerCase().includes(q)
          }
        />
      )}

      {tab === 'releases' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handlePublishRelease}
            className="lg:col-span-5 bg-white border border-[#E4E7E5] rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-brand" />
              <div>
                <h3 className="text-sm font-semibold text-[#11181C]">Publish Android APK Update</h3>
                <p className="text-[11px] text-[#5B6561]">
                  Current web/app base version: v{APP_VERSION_NAME} (code {APP_VERSION_CODE})
                </p>
              </div>
            </div>

            {releaseMsg && (
              <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                {releaseMsg}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#3B4440] mb-1">Version Name *</label>
                <input
                  type="text"
                  required
                  value={releaseForm.versionName}
                  onChange={(e) => setReleaseForm({ ...releaseForm, versionName: e.target.value })}
                  placeholder="e.g. 1.1.0"
                  className="w-full px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B4440] mb-1">Version Code *</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={releaseForm.versionCode}
                  onChange={(e) => setReleaseForm({ ...releaseForm, versionCode: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#3B4440]">Upload APK to Cloudflare R2</label>
              <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-dashed border-[#C7D0CC] bg-[#FAFBFA] hover:bg-[#F2F5F4] text-xs font-semibold text-[#3B4440] cursor-pointer transition-colors">
                <Upload className="w-4 h-4 text-brand" />
                <span>{uploadingApk ? 'Uploading APK to R2...' : 'Choose .apk file to upload (max 40 MB)'}</span>
                <input
                  type="file"
                  accept=".apk,application/vnd.android.package-archive"
                  disabled={uploadingApk}
                  onChange={(e) => void handleApkFileUpload(e)}
                  className="hidden"
                />
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Or Direct APK Download URL *</label>
              <input
                type="text"
                required
                value={releaseForm.downloadUrl}
                onChange={(e) => setReleaseForm({ ...releaseForm, downloadUrl: e.target.value })}
                placeholder="/api/releases/download/... or https://..."
                className="w-full px-3 py-2 text-xs font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">What&apos;s New (Release Notes)</label>
              <textarea
                rows={3}
                value={releaseForm.releaseNotes}
                onChange={(e) => setReleaseForm({ ...releaseForm, releaseNotes: e.target.value })}
                placeholder="e.g. Faster barcode scanner, improved receipt printing, bug fixes"
                className="w-full px-3 py-2 text-xs bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F7F8F7] border border-[#ECEFEE] cursor-pointer">
              <input
                type="checkbox"
                checked={releaseForm.forceUpdate}
                onChange={(e) => setReleaseForm({ ...releaseForm, forceUpdate: e.target.checked })}
                className="mt-0.5 rounded accent-brand"
              />
              <span className="text-xs text-[#3B4440]">
                <strong className="text-[#11181C]">Require update on login</strong> — prompts users immediately with a mandatory download screen until they install this version.
              </span>
            </label>

            <button
              type="submit"
              disabled={uploadingApk}
              className="w-full py-2.5 rounded-lg text-sm font-semibold text-white bg-brand disabled:opacity-50"
            >
              Publish Release
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-[#E4E7E5] rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#ECEFEE]">
              <h3 className="text-sm font-semibold text-[#11181C]">Published APK Versions</h3>
            </div>
            <div className="divide-y divide-[#F0F2F1]">
              {releases.length === 0 ? (
                <div className="p-8 text-center">
                  <p className="text-sm font-medium text-[#11181C]">No APK updates published yet</p>
                  <p className="text-xs text-[#5B6561] mt-1">
                    Upload a newer APK on the left — existing phones will automatically see an update prompt on sign-in.
                  </p>
                </div>
              ) : (
                releases.map((rel) => {
                  const href = rel.downloadUrl.startsWith('http') ? rel.downloadUrl : getApiUrl(rel.downloadUrl);
                  return (
                    <div key={rel.id} className="px-5 py-4 flex items-start justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold font-mono-num text-[#11181C]">v{rel.versionName}</span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono-num font-semibold bg-[#F1F3F2] text-[#4B5551]">
                            Code {rel.versionCode}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                              rel.forceUpdate ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {rel.forceUpdate ? 'Required' : 'Optional'}
                          </span>
                        </div>
                        {rel.releaseNotes && <p className="text-xs text-[#5B6561]">{rel.releaseNotes}</p>}
                        <p className="text-[11px] text-[#7D8883]">
                          Published {formatDateTime(rel.createdAt)}
                          {rel.fileSizeBytes > 0 ? ` · ${(rel.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[#E4E7E5] hover:bg-[#F7F8F7]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          APK
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleDeleteRelease(rel.id)}
                          className="p-1.5 rounded-lg text-[#7D8883] hover:text-rose-700 hover:bg-rose-50"
                          title="Delete release"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Onboard New Pharmacy Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Onboard New Pharmacy"
        subtitle="Create a dedicated pharmacy workspace and owner login."
        maxWidth="md"
      >
        <form onSubmit={handleCreatePharmacy} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Pharmacy Name *</label>
              <input
                type="text"
                required
                value={createForm.pharmacyName}
                onChange={(e) => setCreateForm({ ...createForm, pharmacyName: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Currency</label>
              <select
                value={createForm.currency}
                onChange={(e) => setCreateForm({ ...createForm, currency: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Owner Full Name *</label>
              <input
                type="text"
                required
                value={createForm.ownerName}
                onChange={(e) => setCreateForm({ ...createForm, ownerName: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Owner Phone</label>
              <input
                type="text"
                value={createForm.ownerPhone}
                onChange={(e) => setCreateForm({ ...createForm, ownerPhone: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Owner Email *</label>
              <input
                type="email"
                required
                value={createForm.ownerEmail}
                onChange={(e) => setCreateForm({ ...createForm, ownerEmail: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Initial Password *</label>
              <input
                type="password"
                required
                minLength={8}
                value={createForm.ownerPassword}
                onChange={(e) => setCreateForm({ ...createForm, ownerPassword: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Address</label>
              <input
                type="text"
                value={createForm.address}
                onChange={(e) => setCreateForm({ ...createForm, address: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">License No.</label>
              <input
                type="text"
                value={createForm.licenseNumber}
                onChange={(e) => setCreateForm({ ...createForm, licenseNumber: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-sm font-medium border border-[#E4E7E5] rounded-lg text-[#4B5551]"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-brand rounded-lg">
              Create Pharmacy
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset User Password Modal */}
      <Modal
        open={Boolean(resetUser)}
        onClose={() => setResetUser(null)}
        title={`Reset Password — ${resetUser?.fullName || ''}`}
        subtitle={resetUser?.email}
        maxWidth="sm"
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#3B4440] mb-1">New Temporary Password *</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full px-3.5 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetUser(null)}
              className="px-4 py-2 text-sm font-medium border border-[#E4E7E5] rounded-lg text-[#4B5551]"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-brand rounded-lg">
              Reset Password
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
