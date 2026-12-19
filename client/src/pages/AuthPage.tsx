import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Cross,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  Store,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../sync/apiClient';
import { APP_VERSION_CODE, APP_VERSION_NAME } from '../config/appVersion';
import { BRAND_ACCENTS, CURRENCIES } from '../types';

const DEFAULT_PAYMENTS = ['Cash', 'MTN MoMo', 'Airtel Money', 'Card', 'Insurance', 'Bank Transfer'];

export function AuthPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [step, setStep] = useState<1 | 2>(1);

  // Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Password reset state
  const [resetPin, setResetPin] = useState('');
  const [resetNewPw, setResetNewPw] = useState('');
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);

  // Registration state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [regPin, setRegPin] = useState('');
  const [pharmacyName, setPharmacyName] = useState('');
  const [currency, setCurrency] = useState('UGX');
  const [address, setAddress] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [accentColor, setAccentColor] = useState('#0F6E5D');
  const [paymentMethods, setPaymentMethods] = useState<string[]>(['Cash', 'MTN MoMo', 'Airtel Money', 'Card']);
  const [prefillStarterCatalog, setPrefillStarterCatalog] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const togglePayment = (method: string) => {
    setPaymentMethods((prev) => {
      if (prev.includes(method)) {
        if (prev.length === 1) return prev;
        return prev.filter((m) => m !== method);
      }
      return [...prev, method];
    });
  };

  const passwordScore = (() => {
    let score = 0;
    if (password.length >= 8) score++;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
    if (/\d/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;
    return score;
  })();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (step === 1) {
      if (fullName.trim().length < 2) return setError('Please enter your full name.');
      if (!email.includes('@')) return setError('Please enter a valid email address.');
      if (password.length < 8) return setError('Password must be at least 8 characters.');
      if (regPin.trim() && !/^\d{4,6}$/.test(regPin.trim())) {
        return setError('Recovery PIN must be 4 to 6 digits (or leave it blank).');
      }
      setStep(2);
      return;
    }

    if (pharmacyName.trim().length < 2) {
      setError('Please enter your pharmacy name.');
      return;
    }

    setSubmitting(true);
    try {
      await register({
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        pin: regPin.trim() || undefined,
        pharmacyName: pharmacyName.trim(),
        currency,
        accentColor,
        paymentMethods,
        address: address.trim(),
        licenseNumber: licenseNumber.trim(),
        prefillStarterCatalog,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create account');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetSuccess(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/auth/reset-password-with-pin', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          pin: resetPin.trim(),
          newPassword: resetNewPw,
        }),
      });
      setResetSuccess('Password reset! Sign in with your new password.');
      setPassword('');
      setResetPin('');
      setResetNewPw('');
      setMode('login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = () => {
    setMode('login');
    setError(null);
    setEmail('sarah@ntindapharmacy.ug');
    setPassword('Pharmacy@2026');
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#F7F8F7]">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:col-span-5 bg-[#0F3D35] text-white p-10 flex-col justify-between relative overflow-hidden">
        <div
          className="absolute -right-24 -bottom-24 w-80 h-80 rounded-full opacity-15"
          style={{ background: 'radial-gradient(circle, #6EE7B7 0%, transparent 70%)' }}
        />

        <div className="flex items-center gap-3 relative z-10">
          <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center">
            <Cross className="w-5 h-5 text-emerald-200" />
          </div>
          <div>
            <p className="text-lg font-bold tracking-tight">ShelfCare</p>
            <p className="text-xs text-emerald-200/80">Pharmacy Counter & Accounts</p>
          </div>
        </div>

        <div className="space-y-6 relative z-10 max-w-md">
          <h1 className="text-3xl font-bold leading-tight tracking-tight">
            Run your pharmacy and shop counter with clear daily numbers — even without internet.
          </h1>
          <p className="text-sm text-emerald-100/80 leading-relaxed">
            Sell medicines, cough syrups, creams, perfumes, and daily essentials with barcode scanning, monitor stock and expiry dates, log expenses, and track monthly, quarterly, and yearly profit.
          </p>

          <div className="space-y-3 pt-2">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
                <WifiOff className="w-4 h-4 text-emerald-200" />
              </div>
              <div>
                <p className="text-sm font-semibold">Works offline at the counter</p>
                <p className="text-xs text-emerald-100/75">Keep selling with zero data. Every sale syncs automatically when you reconnect.</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
                <Store className="w-4 h-4 text-emerald-200" />
              </div>
              <div>
                <p className="text-sm font-semibold">Branded to your pharmacy</p>
                <p className="text-xs text-emerald-100/75">Add your pharmacy logo, receipt details, currency, and brand color.</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
                <ShieldCheck className="w-4 h-4 text-emerald-200" />
              </div>
              <div>
                <p className="text-sm font-semibold">Private and secure</p>
                <p className="text-xs text-emerald-100/75">Encrypted passwords, isolated pharmacy records, and role permissions for staff.</p>
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-emerald-200/60 relative z-10">
          Built for Web, Android, and iPhone / iPad
        </p>
      </div>

      {/* Right Auth Form */}
      <div className="lg:col-span-7 flex items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          {/* Mobile Brand Header */}
          <div className="flex items-center gap-2.5 lg:hidden">
            <div className="w-9 h-9 rounded-lg bg-brand text-white flex items-center justify-center">
              <Cross className="w-4 h-4" />
            </div>
            <div>
              <p className="text-base font-bold text-[#11181C]">ShelfCare</p>
              <p className="text-xs text-[#5B6561]">Pharmacy Counter & Accounts</p>
            </div>
          </div>

          <div className="bg-white border border-[#E4E7E5] rounded-2xl p-6 sm:p-7 shadow-xs">
            {/* Mode Switcher */}
            <div className="grid grid-cols-2 p-1 rounded-xl bg-[#F2F4F3] mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`py-2 text-sm font-medium rounded-lg transition-all ${
                  mode === 'login' ? 'bg-white text-[#11181C] shadow-xs' : 'text-[#5B6561] hover:text-[#11181C]'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setStep(1);
                  setError(null);
                }}
                className={`py-2 text-sm font-medium rounded-lg transition-all ${
                  mode === 'register' ? 'bg-white text-[#11181C] shadow-xs' : 'text-[#5B6561] hover:text-[#11181C]'
                }`}
              >
                Register pharmacy
              </button>
            </div>

            {error && (
              <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {error}
              </div>
            )}

            {resetSuccess && (
              <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                {resetSuccess}
              </div>
            )}

            {mode === 'reset' ? (
              <form onSubmit={handleResetPassword} className="space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-[#11181C]">Reset password</h2>
                  <p className="text-xs text-[#5B6561] mt-0.5">
                    Enter your account email and 4–6 digit Recovery PIN while online.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#3B4440] mb-1.5">Email address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@yourpharmacy.com"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#3B4440] mb-1.5">Recovery PIN (4–6 digits)</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    required
                    pattern="\d{4,6}"
                    value={resetPin}
                    onChange={(e) => setResetPin(e.target.value)}
                    placeholder="e.g. 1234"
                    className="w-full px-3.5 py-2.5 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#3B4440] mb-1.5">New Password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={resetNewPw}
                    onChange={(e) => setResetNewPw(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                    }}
                    className="px-4 py-2.5 rounded-lg text-sm font-medium border border-[#E4E7E5] text-[#4B5551] hover:bg-[#F7F8F7]"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 py-2.5 px-4 rounded-lg text-sm font-semibold text-white bg-brand transition-colors disabled:opacity-60"
                  >
                    {submitting ? 'Resetting...' : 'Reset password'}
                  </button>
                </div>

                <p className="text-[11px] text-[#5B6561] pt-1">
                  No Recovery PIN set yet? Ask your Pharmacy Owner (in Branding &amp; Setup → Staff) or Platform Admin to issue a temporary password.
                </p>
              </form>
            ) : mode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-[#11181C]">Welcome back</h2>
                  <p className="text-xs text-[#5B6561] mt-0.5">Sign in to open your pharmacy counter or admin desk.</p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#3B4440] mb-1.5">Email address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@yourpharmacy.com"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-[#3B4440]">Password</label>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError(null);
                        setResetSuccess(null);
                      }}
                      className="text-xs font-medium text-brand hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6C7672] hover:text-[#11181C]"
                      aria-label="Toggle password visibility"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-semibold text-white bg-brand transition-colors disabled:opacity-60"
                >
                  <Lock className="w-4 h-4" />
                  {submitting ? 'Signing in...' : 'Sign in'}
                </button>

                <div className="pt-4 border-t border-[#ECEFEE] space-y-2">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-[#7D8883]">
                    Explore with sample shop
                  </p>
                  <button
                    type="button"
                    onClick={fillDemo}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E4E7E5] bg-[#FAFBFA] hover:bg-[#F1F4F3] text-left transition-colors"
                  >
                    <p className="text-xs font-semibold text-[#11181C]">Ntinda Care Pharmacy &amp; Mart (Uganda Demo)</p>
                    <p className="text-[11px] text-[#5B6561]">Preview UGX sales, cough syrups, perfumes, stock &amp; profit reports</p>
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-[#11181C]">
                      {step === 1 ? 'Create your account' : 'Brand your pharmacy'}
                    </h2>
                    <p className="text-xs text-[#5B6561] mt-0.5">
                      {step === 1 ? 'Step 1 of 2 — Owner login details' : 'Step 2 of 2 — Business name, currency & style'}
                    </p>
                  </div>
                  <span className="text-xs font-mono-num font-semibold px-2.5 py-1 rounded-full bg-brand-soft text-brand">
                    {step} / 2
                  </span>
                </div>

                {step === 1 ? (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-[#3B4440] mb-1.5">Your full name</label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Grace Wanjiku"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#3B4440] mb-1.5">Email address</label>
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="owner@pharmacy.com"
                          className="w-full px-3.5 py-2.5 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#3B4440] mb-1.5">Phone number</label>
                        <input
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+256 7..."
                          className="w-full px-3.5 py-2.5 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#3B4440] mb-1.5">Create password</label>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="At least 8 characters"
                          className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((s) => !s)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6C7672]"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {password.length > 0 && (
                        <div className="mt-2 flex items-center gap-1.5">
                          {[1, 2, 3, 4].map((level) => (
                            <div
                              key={level}
                              className={`h-1 flex-1 rounded-full ${
                                passwordScore >= level
                                  ? passwordScore >= 3
                                    ? 'bg-emerald-600'
                                    : 'bg-amber-500'
                                  : 'bg-[#E4E7E5]'
                              }`}
                            />
                          ))}
                          <span className="text-[11px] text-[#5B6561] ml-1">
                            {passwordScore >= 3 ? 'Strong' : 'Fair'}
                          </span>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#3B4440] mb-1.5">
                        Recovery PIN (4–6 digits, optional)
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        value={regPin}
                        onChange={(e) => setRegPin(e.target.value)}
                        placeholder="Used to reset your password if forgotten"
                        className="w-full px-3.5 py-2.5 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                      />
                    </div>

                    <button
                      type="submit"
                      className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-semibold text-white bg-brand transition-colors"
                    >
                      Continue to pharmacy setup
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-[#3B4440] mb-1.5">Pharmacy name</label>
                      <input
                        type="text"
                        required
                        value={pharmacyName}
                        onChange={(e) => setPharmacyName(e.target.value)}
                        placeholder="e.g. Hope Care Pharmacy"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#3B4440] mb-1.5">Currency</label>
                        <select
                          value={currency}
                          onChange={(e) => setCurrency(e.target.value)}
                          className="w-full px-3 py-2.5 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                        >
                          {CURRENCIES.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#3B4440] mb-1.5">NDA License no. (optional)</label>
                        <input
                          type="text"
                          value={licenseNumber}
                          onChange={(e) => setLicenseNumber(e.target.value)}
                          placeholder="e.g. NDA-2026-04192"
                          className="w-full px-3.5 py-2.5 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#3B4440] mb-1.5">Location / Address (optional)</label>
                      <input
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Street, Building, Town"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#3B4440] mb-1.5">Accepted payment methods</label>
                      <div className="flex flex-wrap gap-1.5">
                        {DEFAULT_PAYMENTS.map((m) => {
                          const selected = paymentMethods.includes(m);
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() => togglePayment(m)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                                selected
                                  ? 'bg-brand-soft border-brand text-brand'
                                  : 'bg-[#F7F8F7] border-[#E4E7E5] text-[#5B6561]'
                              }`}
                            >
                              {selected && <Check className="w-3 h-3" />}
                              {m}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#3B4440] mb-1.5">Brand color</label>
                      <div className="flex items-center gap-2">
                        {BRAND_ACCENTS.map((c) => (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() => setAccentColor(c.hex)}
                            title={c.name}
                            className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform ${
                              accentColor === c.hex ? 'ring-2 ring-offset-2 ring-[#11181C] scale-105' : ''
                            }`}
                            style={{ backgroundColor: c.hex }}
                          >
                            {accentColor === c.hex && <Check className="w-3.5 h-3.5 text-white" />}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F7F8F7] border border-[#E4E7E5] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={prefillStarterCatalog}
                        onChange={(e) => setPrefillStarterCatalog(e.target.checked)}
                        className="mt-0.5 rounded accent-brand"
                      />
                      <span className="text-xs text-[#3B4440] leading-relaxed">
                        <strong className="text-[#11181C]">Pre-fill 34 common Ugandan shop items</strong> — cough syrups, antifungal tubes, painkillers, capsules, perfumes &amp; toiletries (you can adjust prices and stock anytime).
                      </span>
                    </label>

                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="px-4 py-2.5 rounded-lg text-sm font-medium border border-[#E4E7E5] text-[#4B5551] hover:bg-[#F7F8F7]"
                      >
                        Back
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="flex-1 py-2.5 px-4 rounded-lg text-sm font-semibold text-white bg-brand transition-colors disabled:opacity-60"
                      >
                        {submitting ? 'Setting up pharmacy...' : 'Finish & open counter'}
                      </button>
                    </div>
                  </>
                )}
              </form>
            )}
          </div>
          <p className="text-center text-[11px] font-mono-num text-[#7D8883]">
            ShelfCare v{APP_VERSION_NAME} (build {APP_VERSION_CODE})
          </p>
        </div>
      </div>
    </div>
  );
}
