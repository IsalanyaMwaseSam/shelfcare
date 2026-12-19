import React, { useEffect, useState } from 'react';
import {
  Check,
  Cloud,
  Download,
  KeyRound,
  Palette,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { localDb, savePharmacyBrandingOffline } from '../db/localDb';
import { apiRequest, getConfiguredApiBase, setConfiguredApiBase } from '../sync/apiClient';
import { syncEngine } from '../sync/syncEngine';
import { Modal } from '../components/Modal';
import { APP_VERSION_NAME } from '../config/appVersion';
import { BRAND_ACCENTS, CURRENCIES, type PharmacyProfile } from '../types';
import { downloadOrShareTextFile } from '../utils/exportHelper';
import { formatDateTime } from '../utils/format';

interface StaffRow {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: string;
  isActive: boolean;
  lastLoginAt: string | null;
}

const ALL_PAYMENT_OPTIONS = ['Cash', 'MTN MoMo', 'Airtel Money', 'Card', 'Insurance', 'Bank Transfer', 'Credit'];

export function SettingsPage() {
  const { user, pharmacy, updateLocalPharmacy, syncState, triggerSync } = useAuth();
  const [section, setSection] = useState<'branding' | 'staff' | 'sync' | 'security'>('branding');

  const [form, setForm] = useState({
    name: pharmacy?.name || '',
    tagline: pharmacy?.tagline || '',
    phone: pharmacy?.phone || '',
    email: pharmacy?.email || '',
    address: pharmacy?.address || '',
    licenseNumber: pharmacy?.licenseNumber || '',
    currency: pharmacy?.currency || 'UGX',
    taxRate: String(pharmacy?.taxRate ?? 0),
    receiptFooter: pharmacy?.receiptFooter || '',
    accentColor: pharmacy?.accentColor || '#0F6E5D',
    logoData: pharmacy?.logoData || '',
    paymentMethods: pharmacy?.paymentMethods || ['Cash', 'MTN MoMo', 'Airtel Money', 'Card'],
  });
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [serverUrl, setServerUrl] = useState(getConfiguredApiBase());
  const [serverUrlSaved, setServerUrlSaved] = useState(false);

  // Staff state
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [newStaff, setNewStaff] = useState({ fullName: '', email: '', phone: '', password: '', role: 'staff' as 'staff' | 'owner' });
  const [resetStaffTarget, setResetStaffTarget] = useState<StaffRow | null>(null);
  const [staffNewPw, setStaffNewPw] = useState('');

  // Password & Recovery PIN state
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [pwStatus, setPwStatus] = useState<{ ok?: string; err?: string }>({});
  const [pinValue, setPinValue] = useState('');
  const [pinStatus, setPinStatus] = useState<{ ok?: string; err?: string }>({});

  useEffect(() => {
    if (!pharmacy) return;
    setForm({
      name: pharmacy.name,
      tagline: pharmacy.tagline,
      phone: pharmacy.phone,
      email: pharmacy.email,
      address: pharmacy.address,
      licenseNumber: pharmacy.licenseNumber,
      currency: pharmacy.currency,
      taxRate: String(pharmacy.taxRate ?? 0),
      receiptFooter: pharmacy.receiptFooter,
      accentColor: pharmacy.accentColor,
      logoData: pharmacy.logoData,
      paymentMethods: pharmacy.paymentMethods.length ? pharmacy.paymentMethods : ['Cash', 'Mobile Money', 'Card'],
    });
  }, [pharmacy]);

  const loadStaff = async () => {
    if (user?.role !== 'owner' && user?.role !== 'super_admin') return;
    try {
      setStaffError(null);
      const res = await apiRequest<{ staff: StaffRow[] }>('/api/pharmacy/staff');
      setStaff(res.staff);
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Connect online to manage staff accounts.');
    }
  };

  useEffect(() => {
    if (section === 'staff') {
      void loadStaff();
    }
  }, [section]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      setSavedMsg('Please choose a logo image under 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== 'string') return;
      const dataUrl = reader.result;
      try {
        const uploaded = await apiRequest<{ url: string; storage: 'r2' | 'inline' }>('/api/uploads/image', {
          method: 'POST',
          body: JSON.stringify({ dataUrl, folder: 'logos' }),
        });
        setForm((f) => ({ ...f, logoData: uploaded.url }));
        setSavedMsg(uploaded.storage === 'r2' ? 'Logo uploaded to Cloudflare R2. Click Save Branding to apply.' : 'Logo ready. Click Save Branding to apply.');
      } catch {
        // Offline fallback — store data URL locally and sync later
        setForm((f) => ({ ...f, logoData: dataUrl }));
        setSavedMsg('Logo saved offline. Click Save Branding to apply.');
      }
    };
    reader.readAsDataURL(file);
  };

  const togglePayment = (method: string) => {
    setForm((f) => {
      const exists = f.paymentMethods.includes(method);
      if (exists && f.paymentMethods.length === 1) return f;
      return {
        ...f,
        paymentMethods: exists ? f.paymentMethods.filter((m) => m !== method) : [...f.paymentMethods, method],
      };
    });
  };

  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pharmacy) return;
    const updated: PharmacyProfile = {
      ...pharmacy,
      name: form.name.trim(),
      tagline: form.tagline.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      address: form.address.trim(),
      licenseNumber: form.licenseNumber.trim(),
      currency: form.currency,
      taxRate: Math.max(0, Math.min(50, Number(form.taxRate) || 0)),
      receiptFooter: form.receiptFooter.trim(),
      accentColor: form.accentColor,
      logoData: form.logoData,
      paymentMethods: form.paymentMethods,
      updatedAt: new Date().toISOString(),
    };
    await savePharmacyBrandingOffline(updated);
    updateLocalPharmacy(updated);
    void syncEngine.syncNow();
    setSavedMsg('Business branding saved and synced.');
    window.setTimeout(() => setSavedMsg(null), 3500);
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffError(null);
    try {
      await apiRequest('/api/pharmacy/staff', {
        method: 'POST',
        body: JSON.stringify(newStaff),
      });
      setNewStaff({ fullName: '', email: '', phone: '', password: '', role: 'staff' });
      await loadStaff();
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Could not add staff account');
    }
  };

  const handleToggleStaff = async (member: StaffRow) => {
    try {
      await apiRequest(`/api/pharmacy/staff/${member.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !member.isActive }),
      });
      await loadStaff();
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Could not update staff status');
    }
  };

  const handleBackupDownload = async () => {
    if (!pharmacy) return;
    const [products, sales, expenses, movements] = await Promise.all([
      localDb.products.where('pharmacyId').equals(pharmacy.id).toArray(),
      localDb.sales.where('pharmacyId').equals(pharmacy.id).toArray(),
      localDb.expenses.where('pharmacyId').equals(pharmacy.id).toArray(),
      localDb.stockMovements.where('pharmacyId').equals(pharmacy.id).toArray(),
    ]);
    const payload = {
      exportedAt: new Date().toISOString(),
      pharmacy,
      products,
      sales,
      expenses,
      movements,
    };
    await downloadOrShareTextFile(
      `shelfcare-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      'application/json',
      'ShelfCare Backup',
      'download'
    );
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwStatus({});
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(pwForm),
      });
      setPwForm({ currentPassword: '', newPassword: '' });
      setPwStatus({ ok: 'Password updated successfully.' });
    } catch (err) {
      setPwStatus({ err: err instanceof Error ? err.message : 'Could not update password' });
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinStatus({});
    try {
      await apiRequest('/api/auth/set-pin', {
        method: 'POST',
        body: JSON.stringify({ pin: pinValue.trim() }),
      });
      setPinValue('');
      setPinStatus({ ok: 'Recovery PIN saved. You can use it anytime on "Forgot password?".' });
    } catch (err) {
      setPinStatus({ err: err instanceof Error ? err.message : 'Could not save Recovery PIN' });
    }
  };

  const handleResetStaffPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetStaffTarget) return;
    setStaffError(null);
    try {
      await apiRequest(`/api/pharmacy/staff/${resetStaffTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: staffNewPw }),
      });
      setResetStaffTarget(null);
      setStaffNewPw('');
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Could not reset staff password');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[#11181C] tracking-tight">Branding &amp; Setup</h2>
        <p className="text-sm text-[#5B6561]">Customize how your pharmacy looks on receipts, manage staff, and check offline sync.</p>
      </div>

      {/* Section Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'branding', label: 'Business Branding', icon: Palette },
            { id: 'staff', label: 'Staff Accounts', icon: Users },
            { id: 'sync', label: 'Offline & Sync', icon: Cloud },
            { id: 'security', label: 'Password & Security', icon: KeyRound },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors ${
                section === tab.id
                  ? 'bg-brand text-white border-brand'
                  : 'bg-white border-[#E4E7E5] text-[#5B6561] hover:text-[#11181C]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {section === 'branding' && (
        <form onSubmit={handleSaveBranding} className="bg-white border border-[#E4E7E5] rounded-2xl p-6 space-y-5 max-w-3xl">
          {savedMsg && (
            <div className="px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
              {savedMsg}
            </div>
          )}

          {/* Logo Upload */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-5 border-b border-[#ECEFEE]">
            <div className="w-16 h-16 rounded-xl border border-[#E4E7E5] bg-[#F7F8F7] flex items-center justify-center overflow-hidden shrink-0">
              {form.logoData ? (
                <img src={form.logoData} alt="Pharmacy logo" className="w-full h-full object-cover" />
              ) : (
                <span className="text-xs font-semibold text-[#7D8883]">LOGO</span>
              )}
            </div>
            <div className="space-y-1.5">
              <p className="text-sm font-semibold text-[#11181C]">Pharmacy Logo</p>
              <p className="text-xs text-[#5B6561]">Shown in the sidebar and printed at the top of customer receipts (PNG or JPG, max 300 KB).</p>
              <div className="flex items-center gap-2 pt-1">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#F7F8F7] border border-[#E4E7E5] hover:bg-[#ECEFEE] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Upload Logo
                  <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                </label>
                {form.logoData && (
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, logoData: '' }))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Pharmacy Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3.5 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Tagline</label>
              <input
                type="text"
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                placeholder="e.g. Trusted neighborhood care"
                className="w-full px-3.5 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Phone Number</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3.5 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Business Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3.5 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">License Number</label>
              <input
                type="text"
                value={form.licenseNumber}
                onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })}
                className="w-full px-3.5 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#3B4440] mb-1">Physical Address</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3.5 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Currency</label>
              <select
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value })}
                className="w-full px-3.5 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Default Tax / VAT Rate (%)</label>
              <input
                type="number"
                min="0"
                max="50"
                step="0.5"
                value={form.taxRate}
                onChange={(e) => setForm({ ...form, taxRate: e.target.value })}
                className="w-full px-3.5 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#3B4440] mb-1.5">Accepted Payment Methods</label>
            <div className="flex flex-wrap gap-2">
              {ALL_PAYMENT_OPTIONS.map((m) => {
                const active = form.paymentMethods.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => togglePayment(m)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-brand-soft border-brand text-brand'
                        : 'bg-[#F7F8F7] border-[#E4E7E5] text-[#5B6561]'
                    }`}
                  >
                    {active && <Check className="w-3 h-3" />}
                    {m}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#3B4440] mb-1.5">Brand Accent Color</label>
            <div className="flex flex-wrap items-center gap-2.5">
              {BRAND_ACCENTS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => setForm({ ...form, accentColor: c.hex })}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium ${
                    form.accentColor === c.hex ? 'border-[#11181C] bg-[#F7F8F7]' : 'border-[#E4E7E5]'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full" style={{ backgroundColor: c.hex }} />
                  {c.name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#3B4440] mb-1">Receipt Footer Note</label>
            <input
              type="text"
              value={form.receiptFooter}
              onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
              placeholder="Thank you for visiting us."
              className="w-full px-3.5 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
            />
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-brand transition-colors"
            >
              <Save className="w-4 h-4" />
              Save Branding
            </button>
          </div>
        </form>
      )}

      {section === 'staff' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-white border border-[#E4E7E5] rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#ECEFEE]">
              <h3 className="text-sm font-semibold text-[#11181C]">Pharmacy Team</h3>
            </div>
            {staffError && (
              <div className="m-4 px-3.5 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                {staffError}
              </div>
            )}
            <div className="divide-y divide-[#F0F2F1]">
              {staff.map((m) => (
                <div key={m.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#11181C]">
                      {m.fullName}{' '}
                      <span className="ml-1.5 px-2 py-0.5 rounded-md text-[10px] uppercase font-semibold bg-[#F1F3F2] text-[#4B5551]">
                        {m.role}
                      </span>
                    </p>
                    <p className="text-xs text-[#5B6561]">
                      {m.email} {m.lastLoginAt ? `· Last sign-in ${formatDateTime(m.lastLoginAt)}` : ''}
                    </p>
                  </div>
                  {m.id !== user?.id && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setResetStaffTarget(m);
                          setStaffNewPw('');
                        }}
                        className="px-2.5 py-1 rounded-lg text-xs font-medium border border-[#E4E7E5] text-[#3B4440] hover:bg-[#F7F8F7]"
                      >
                        Reset PW
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleStaff(m)}
                        className={`px-3 py-1 rounded-lg text-xs font-medium border ${
                          m.isActive
                            ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                            : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                        }`}
                      >
                        {m.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {staff.length === 0 && !staffError && (
                <p className="p-6 text-xs text-[#5B6561] text-center">No staff accounts loaded yet.</p>
              )}
            </div>
          </div>

          <form
            onSubmit={handleAddStaff}
            className="lg:col-span-5 bg-white border border-[#E4E7E5] rounded-2xl p-5 space-y-3.5 self-start"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-brand" />
              <h3 className="text-sm font-semibold text-[#11181C]">Add Cashier / Pharmacist</h3>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={newStaff.fullName}
                onChange={(e) => setNewStaff({ ...newStaff, fullName: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Email *</label>
              <input
                type="email"
                required
                value={newStaff.email}
                onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#3B4440] mb-1">Phone</label>
                <input
                  type="text"
                  value={newStaff.phone}
                  onChange={(e) => setNewStaff({ ...newStaff, phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B4440] mb-1">Role</label>
                <select
                  value={newStaff.role}
                  onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value as 'staff' | 'owner' })}
                  className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                >
                  <option value="staff">Counter Staff</option>
                  <option value="owner">Co-Owner</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Initial Password *</label>
              <input
                type="password"
                required
                minLength={8}
                value={newStaff.password}
                onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })}
                placeholder="At least 8 characters"
                className="w-full px-3 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg text-sm font-semibold text-white bg-brand transition-colors"
            >
              Create Staff Account
            </button>
          </form>
        </div>
      )}

      {section === 'sync' && (
        <div className="bg-white border border-[#E4E7E5] rounded-2xl p-6 max-w-2xl space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#11181C]">Offline Storage &amp; Cloud Sync</h3>
              <p className="text-xs text-[#5B6561] mt-1">
                All sales, stock updates, and expenses are written to this device first so your counter never stalls without data.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-[#F7F8F7] border border-[#E4E7E5] text-[11px] font-mono-num font-semibold text-[#4B5551] shrink-0">
              v{APP_VERSION_NAME}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-[#F7F8F7] border border-[#ECEFEE]">
              <p className="text-[11px] text-[#5B6561]">Connection</p>
              <p className="text-sm font-semibold text-[#11181C] mt-0.5 capitalize">{syncState.status}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F7F8F7] border border-[#ECEFEE]">
              <p className="text-[11px] text-[#5B6561]">Pending Uploads</p>
              <p className="text-sm font-mono-num font-semibold text-[#11181C] mt-0.5">{syncState.pendingCount}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F7F8F7] border border-[#ECEFEE]">
              <p className="text-[11px] text-[#5B6561]">Last Synced</p>
              <p className="text-xs font-medium text-[#11181C] mt-1">
                {syncState.lastSyncedAt ? formatDateTime(syncState.lastSyncedAt) : 'Not synced yet'}
              </p>
            </div>
          </div>

          {syncState.lastError && (
            <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {syncState.lastError}
            </div>
          )}

          <div className="pt-4 border-t border-[#ECEFEE] space-y-2.5">
            <div>
              <p className="text-xs font-semibold text-[#11181C]">Cloud Sync Server URL (for Mobile App)</p>
              <p className="text-[11px] text-[#5B6561]">
                Leave blank for standalone offline mode, or enter your hosted ShelfCare server address (e.g. https://api.yourpharmacy.ug).
              </p>
            </div>
            <div className="flex gap-2">
              <input
                type="url"
                value={serverUrl}
                onChange={(e) => {
                  setServerUrl(e.target.value);
                  setServerUrlSaved(false);
                }}
                placeholder="https://your-server-address"
                className="flex-1 px-3 py-2 text-xs font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
              <button
                type="button"
                onClick={() => {
                  setConfiguredApiBase(serverUrl);
                  setServerUrlSaved(true);
                }}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#E4E7E5] bg-white hover:bg-[#F7F8F7]"
              >
                {serverUrlSaved ? 'Saved' : 'Save URL'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => void triggerSync(false)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-brand"
            >
              <RefreshCw className={`w-4 h-4 ${syncState.status === 'syncing' ? 'animate-spin' : ''}`} />
              Sync Now
            </button>
            <button
              type="button"
              onClick={() => void triggerSync(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-[#E4E7E5] hover:bg-[#F7F8F7]"
            >
              Full Re-sync from Server
            </button>
            <button
              type="button"
              onClick={() => void handleBackupDownload()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-[#E4E7E5] hover:bg-[#F7F8F7]"
            >
              <Download className="w-4 h-4" />
              Download Local JSON Backup
            </button>
          </div>
        </div>
      )}

      {section === 'security' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-3xl">
          <form onSubmit={handleChangePassword} className="bg-white border border-[#E4E7E5] rounded-2xl p-6 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[#11181C]">Update Account Password</h3>
              <p className="text-xs text-[#5B6561] mt-0.5">Use a strong password of at least 8 characters.</p>
            </div>
            {pwStatus.ok && (
              <div className="px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
                {pwStatus.ok}
              </div>
            )}
            {pwStatus.err && (
              <div className="px-3.5 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {pwStatus.err}
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">Current Password</label>
              <input
                type="password"
                required
                value={pwForm.currentPassword}
                onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                className="w-full px-3.5 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">New Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={pwForm.newPassword}
                onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                className="w-full px-3.5 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-brand"
            >
              Update Password
            </button>
          </form>

          <form onSubmit={handleSavePin} className="bg-white border border-[#E4E7E5] rounded-2xl p-6 space-y-4 self-start">
            <div>
              <h3 className="text-sm font-semibold text-[#11181C]">Recovery PIN (4–6 Digits)</h3>
              <p className="text-xs text-[#5B6561] mt-0.5">
                {user?.hasPin
                  ? 'A Recovery PIN is active on this account. Enter a new PIN below to update it.'
                  : 'Set a quick 4–6 digit PIN so you can reset your password anytime from the Sign In screen.'}
              </p>
            </div>
            {pinStatus.ok && (
              <div className="px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
                {pinStatus.ok}
              </div>
            )}
            {pinStatus.err && (
              <div className="px-3.5 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {pinStatus.err}
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[#3B4440] mb-1">New 4–6 Digit PIN</label>
              <input
                type="password"
                inputMode="numeric"
                required
                pattern="\d{4,6}"
                maxLength={6}
                value={pinValue}
                onChange={(e) => setPinValue(e.target.value)}
                placeholder="e.g. 2580"
                className="w-full px-3.5 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-brand"
            >
              {user?.hasPin ? 'Update Recovery PIN' : 'Save Recovery PIN'}
            </button>
          </form>
        </div>
      )}

      <Modal
        open={Boolean(resetStaffTarget)}
        onClose={() => setResetStaffTarget(null)}
        title={`Reset Password — ${resetStaffTarget?.fullName || ''}`}
        subtitle={resetStaffTarget?.email}
        maxWidth="sm"
      >
        <form onSubmit={handleResetStaffPassword} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#3B4440] mb-1">New Password (min 8 chars) *</label>
            <input
              type="password"
              required
              minLength={8}
              autoFocus
              value={staffNewPw}
              onChange={(e) => setStaffNewPw(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetStaffTarget(null)}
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
