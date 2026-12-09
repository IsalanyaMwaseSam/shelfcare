import React, { useEffect, useMemo, useState } from 'react';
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

function WorkspaceApp() {
  const { user, pharmacy, loading } = useAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');

  useEffect(() => {
    if (user?.role === 'super_admin') {
      setActiveTab('admin');
    } else if (activeTab === 'admin') {
      setActiveTab('dashboard');
    }
  }, [user?.role]);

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
      </>
    );
  }

  return (
    <>
      <UpdatePrompt triggerKey={user.id} allowSkipForce={user.role === 'super_admin'} />
      <Layout activeTab={activeTab} onChangeTab={setActiveTab} lowStockCount={lowStockCount}>
        {user.role === 'super_admin' ? (
          <SuperAdminPage />
        ) : (
          <>
            {activeTab === 'dashboard' && (
              <DashboardPage
                products={products}
                sales={sales}
                expenses={expenses}
                onNavigate={setActiveTab}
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
