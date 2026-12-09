import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { useLiveQuery } from 'dexie-react-hooks';
import { AuthProvider, useAuth } from './context/AuthContext';
import { localDb } from './db/localDb';
import { Layout } from './components/Layout';
import { UpdatePrompt } from './components/UpdatePrompt';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { SalesPage } from './pages/SalesPage';
import { InventoryPage } from './pages/InventoryPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { SuperAdminPage } from './pages/SuperAdminPage';
import type { ActiveTab } from './types';
import { closeTopModalIfAny } from './utils/backHandler';

function WorkspaceApp() {
  const { user, pharmacy, loading } = useAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [tabHistory, setTabHistory] = useState<ActiveTab[]>([]);
  const [exitToast, setExitToast] = useState(false);
  const lastBackPressRef = useRef<number>(0);

  useEffect(() => {
    if (user?.role === 'super_admin') {
      setActiveTab('admin');
      setTabHistory([]);
    } else if (activeTab === 'admin') {
      setActiveTab('dashboard');
      setTabHistory([]);
    }
  }, [user?.role]);

  const navigateTab = useCallback(
    (next: ActiveTab) => {
      if (next === activeTab) return;
      setTabHistory((prev) => [...prev.slice(-10), activeTab]);
      setActiveTab(next);
    },
    [activeTab]
  );

  // Native Android back button: close modal -> go back through tabs -> double-back to exit
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const listenerPromise = CapApp.addListener('backButton', () => {
      if (closeTopModalIfAny()) {
        return;
      }

      if (user && user.role !== 'super_admin') {
        if (tabHistory.length > 0) {
          const prev = tabHistory[tabHistory.length - 1];
          setTabHistory((h) => h.slice(0, -1));
          setActiveTab(prev);
          return;
        }
        if (activeTab !== 'dashboard') {
          setActiveTab('dashboard');
          return;
        }
      }

      const now = Date.now();
      if (now - lastBackPressRef.current < 2200) {
        void CapApp.exitApp();
      } else {
        lastBackPressRef.current = now;
        setExitToast(true);
        window.setTimeout(() => setExitToast(false), 2200);
      }
    });

    return () => {
      void listenerPromise.then((handle) => handle.remove());
    };
  }, [user, activeTab, tabHistory]);

  const pharmacyId = pharmacy?.id || user?.pharmacyId || '';

  const products = useLiveQuery(
    () => (pharmacyId ? localDb.products.where('pharmacyId').equals(pharmacyId).toArray() : []),
    [pharmacyId],
    []
  );

  const sales = useLiveQuery(
    () => (pharmacyId ? localDb.sales.where('pharmacyId').equals(pharmacyId).toArray() : []),
    [pharmacyId],
    []
  );

  const expenses = useLiveQuery(
    () => (pharmacyId ? localDb.expenses.where('pharmacyId').equals(pharmacyId).toArray() : []),
    [pharmacyId],
    []
  );

  const movements = useLiveQuery(
    () => (pharmacyId ? localDb.stockMovements.where('pharmacyId').equals(pharmacyId).toArray() : []),
    [pharmacyId],
    []
  );

  const lowStockCount = useMemo(
    () => products.filter((p) => !p.deletedAt && p.quantity <= p.reorderLevel).length,
    [products]
  );

  const exitPromptOverlay = exitToast ? (
    <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[80] px-4 py-2 rounded-full bg-[#11181C] text-white text-xs font-medium shadow-lg pointer-events-none">
      Press back again to exit ShelfCare
    </div>
  ) : null;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8F7] text-sm text-[#5B6561]">
        Loading ShelfCare...
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <UpdatePrompt triggerKey="logged_out" />
        <AuthPage />
        {exitPromptOverlay}
      </>
    );
  }

  return (
    <>
      <UpdatePrompt triggerKey={user.id} allowSkipForce={user.role === 'super_admin'} />
      <Layout activeTab={activeTab} onChangeTab={navigateTab} lowStockCount={lowStockCount}>
        {user.role === 'super_admin' ? (
          <SuperAdminPage />
        ) : (
          <>
            {activeTab === 'dashboard' && (
              <DashboardPage
                products={products}
                sales={sales}
                expenses={expenses}
                onNavigate={navigateTab}
              />
            )}
            {activeTab === 'sales' && <SalesPage products={products} sales={sales} />}
            {activeTab === 'inventory' && <InventoryPage products={products} movements={movements} />}
            {activeTab === 'expenses' && <ExpensesPage expenses={expenses} />}
            {activeTab === 'reports' && <ReportsPage sales={sales} expenses={expenses} />}
            {activeTab === 'settings' && <SettingsPage />}
          </>
        )}
      </Layout>
      {exitPromptOverlay}
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <WorkspaceApp />
    </AuthProvider>
  );
}
