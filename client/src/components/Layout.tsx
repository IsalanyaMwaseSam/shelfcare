import React from 'react';
import {
  BarChart3,
  Cloud,
  CloudOff,
  Cross,
  LayoutDashboard,
  LogOut,
  Package,
  Receipt,
  RefreshCw,
  Settings,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { ActiveTab } from '../types';

interface LayoutProps {
  activeTab: ActiveTab;
  onChangeTab: (tab: ActiveTab) => void;
  lowStockCount: number;
  children: React.ReactNode;
}

export function Layout({ activeTab, onChangeTab, lowStockCount, children }: LayoutProps) {
  const { user, pharmacy, syncState, triggerSync, logout } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = isSuperAdmin
    ? [{ id: 'admin', label: 'Platform Admin', shortLabel: 'Admin', icon: ShieldCheck }]
    : [
        { id: 'dashboard', label: 'Overview', shortLabel: 'Home', icon: LayoutDashboard },
        { id: 'sales', label: 'Counter & Sales', shortLabel: 'Sales', icon: ShoppingBag },
        { id: 'inventory', label: 'Stock & Expiry', shortLabel: 'Stock', icon: Package, badge: lowStockCount },
        { id: 'expenses', label: 'Expenses', shortLabel: 'Expenses', icon: Receipt },
        { id: 'reports', label: 'Profit Reports', shortLabel: 'Reports', icon: BarChart3 },
        { id: 'settings', label: 'Branding & Setup', shortLabel: 'Settings', icon: Settings },
      ];

  const renderSyncPill = () => {
    if (isSuperAdmin) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
          <ShieldCheck className="w-3.5 h-3.5" />
          Super Admin
        </span>
      );
    }

    if (syncState.status === 'offline') {
      return (
        <button
          type="button"
          onClick={() => void triggerSync()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition-colors"
          title="Working offline. Changes are saved on this device and will sync automatically when online."
        >
          <CloudOff className="w-3.5 h-3.5" />
          <span>Offline{syncState.pendingCount > 0 ? ` · ${syncState.pendingCount} pending` : ''}</span>
        </button>
      );
    }

    if (syncState.status === 'syncing') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-sky-50 text-sky-700 border border-sky-200">
          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          <span>Syncing...</span>
        </span>
      );
    }

    return (
      <button
        type="button"
        onClick={() => void triggerSync()}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors"
        title="Click to sync now"
      >
        <Cloud className="w-3.5 h-3.5" />
        <span>{syncState.pendingCount > 0 ? `${syncState.pendingCount} pending` : 'Synced'}</span>
      </button>
    );
  };

  return (
    <div className="min-h-screen flex bg-[#F7F8F7] text-[#11181C] overflow-x-hidden max-w-full">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-white border-r border-[#E4E7E5] sticky top-0 h-screen no-print">
        <div className="px-5 py-4 border-b border-[#ECEFEE] flex items-center gap-3">
          {pharmacy?.logoData ? (
            <img src={pharmacy.logoData} alt={pharmacy.name} className="w-9 h-9 rounded-lg object-cover border border-[#E4E7E5]" />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-brand text-white flex items-center justify-center shrink-0">
              <Cross className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#11181C] truncate">
              {isSuperAdmin ? 'ShelfCare Admin' : pharmacy?.name || 'ShelfCare'}
            </p>
            <p className="text-[11px] text-[#5B6561] truncate">
              {isSuperAdmin ? 'Multi-pharmacy control' : pharmacy?.tagline || 'Pharmacy counter'}
            </p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-brand-soft text-brand'
                    : 'text-[#4B5551] hover:bg-[#F3F5F4] hover:text-[#11181C]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`w-4 h-4 ${isActive ? 'text-brand' : 'text-[#6C7672]'}`} />
                  {item.label}
                </span>
                {item.badge && item.badge > 0 ? (
                  <span className="px-1.5 py-0.5 text-[11px] font-mono-num font-semibold rounded-full bg-amber-100 text-amber-800">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#ECEFEE] space-y-2.5">
          <div className="px-3 py-2 rounded-lg bg-[#F7F8F7] border border-[#ECEFEE]">
            <p className="text-xs font-semibold text-[#11181C] truncate">{user?.fullName}</p>
            <p className="text-[11px] text-[#5B6561] truncate">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[#5B6561] hover:text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 max-w-full">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E4E7E5] px-3 sm:px-4 lg:px-7 pt-[max(0.65rem,env(safe-area-inset-top))] pb-2.5 flex items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-2.5 lg:hidden min-w-0">
            {pharmacy?.logoData ? (
              <img src={pharmacy.logoData} alt={pharmacy.name} className="w-8 h-8 rounded-lg object-cover border border-[#E4E7E5]" />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-brand text-white flex items-center justify-center shrink-0">
                <Cross className="w-4 h-4" />
              </div>
            )}
            <span className="text-sm font-bold truncate">
              {isSuperAdmin ? 'ShelfCare Admin' : pharmacy?.name || 'ShelfCare'}
            </span>
          </div>

          <div className="hidden lg:block">
            <h1 className="text-sm font-semibold text-[#11181C]">
              {navItems.find((n) => n.id === activeTab)?.label || 'ShelfCare'}
            </h1>
          </div>

          <div className="flex items-center gap-2.5">
            {renderSyncPill()}
            <button
              type="button"
              onClick={logout}
              className="lg:hidden p-1.5 rounded-lg text-[#5B6561] hover:text-rose-700 hover:bg-rose-50"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 px-3 py-4 sm:p-5 lg:p-7 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-8 max-w-7xl w-full mx-auto min-w-0">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      {!isSuperAdmin && (
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E4E7E5] px-1 pt-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))] grid grid-cols-6 no-print">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`relative flex flex-col items-center justify-center py-1 rounded-lg text-[10px] font-medium transition-colors ${
                  isActive ? 'text-brand' : 'text-[#6C7672]'
                }`}
              >
                <Icon className="w-4 h-4 mb-0.5" />
                <span className="truncate max-w-full">{item.shortLabel}</span>
                {item.badge && item.badge > 0 ? (
                  <span className="absolute top-0.5 right-2.5 w-2 h-2 rounded-full bg-amber-500" />
                ) : null}
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
