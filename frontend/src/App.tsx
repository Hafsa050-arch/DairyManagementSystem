import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, getHomePathForRole, useAuth, UserRole } from './lib/auth';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { PosPage } from './pages/PosPage';
import { AdditionalPurchasePage } from './pages/AdditionalPurchasePage';
import { CustomersPage } from './pages/CustomersPage';
import { Customer360Page } from './pages/Customer360Page';
import { PlansPage } from './pages/PlansPage';
import { SubscriptionsPage } from './pages/SubscriptionsPage';
import { DeliveriesPage } from './pages/DeliveriesPage';
import { MyDeliveriesPage } from './pages/MyDeliveriesPage';
import { DeliveryPerformancePage } from './pages/DeliveryPerformancePage';
import { BillsPage } from './pages/BillsPage';
import { BillDetailPage } from './pages/BillDetailPage';
import { OutstandingPage } from './pages/OutstandingPage';
import { InventoryPage, LowStockPage, StockLedgerPage } from './pages/InventoryPage';
import { PurchasesPage } from './pages/PurchasesPage';
import { CategoriesPage, PriceHistoryPage, ProductsPage, SuppliersPage } from './pages/CatalogPages';
import { ExpensesPage } from './pages/ExpensesPage';
import { ReportsPage } from './pages/ReportsPage';
import { UsersPage } from './pages/UsersPage';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Loading DSMS...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireRole({ roles, children }: { roles: UserRole[]; children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) {
    return <Navigate to={getHomePathForRole(user.role)} replace />;
  }
  return <>{children}</>;
}

function HomeRoute() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'ADMIN' || user.role === 'MANAGER') {
    return <DashboardPage />;
  }
  return <Navigate to={getHomePathForRole(user.role)} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            element={
              <RequireAuth>
                <Layout />
              </RequireAuth>
            }
          >
            <Route path="/" element={<HomeRoute />} />
            <Route
              path="/pos"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER', 'CASHIER']}>
                  <PosPage />
                </RequireRole>
              }
            />
            <Route
              path="/additional-purchase"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER', 'CASHIER']}>
                  <AdditionalPurchasePage />
                </RequireRole>
              }
            />
            <Route
              path="/customers"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER', 'CASHIER']}>
                  <CustomersPage />
                </RequireRole>
              }
            />
            <Route
              path="/customers/:id"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER', 'CASHIER']}>
                  <Customer360Page />
                </RequireRole>
              }
            />
            <Route
              path="/plans"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER']}>
                  <PlansPage />
                </RequireRole>
              }
            />
            <Route
              path="/subscriptions"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER']}>
                  <SubscriptionsPage />
                </RequireRole>
              }
            />
            <Route
              path="/deliveries"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER']}>
                  <DeliveriesPage />
                </RequireRole>
              }
            />
            <Route
              path="/my-deliveries"
              element={
                <RequireRole roles={['DELIVERY', 'ADMIN', 'MANAGER']}>
                  <MyDeliveriesPage />
                </RequireRole>
              }
            />
            <Route
              path="/delivery-performance"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER']}>
                  <DeliveryPerformancePage />
                </RequireRole>
              }
            />
            <Route
              path="/bills"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER', 'CASHIER']}>
                  <BillsPage />
                </RequireRole>
              }
            />
            <Route
              path="/bills/:id"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER', 'CASHIER']}>
                  <BillDetailPage />
                </RequireRole>
              }
            />
            <Route
              path="/outstanding"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER', 'CASHIER']}>
                  <OutstandingPage />
                </RequireRole>
              }
            />
            <Route
              path="/inventory"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER', 'CASHIER']}>
                  <InventoryPage />
                </RequireRole>
              }
            />
            <Route
              path="/low-stock"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER', 'CASHIER']}>
                  <LowStockPage />
                </RequireRole>
              }
            />
            <Route
              path="/stock-ledger"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER']}>
                  <StockLedgerPage />
                </RequireRole>
              }
            />
            <Route
              path="/purchases"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER']}>
                  <PurchasesPage />
                </RequireRole>
              }
            />
            <Route
              path="/products"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER']}>
                  <ProductsPage />
                </RequireRole>
              }
            />
            <Route
              path="/categories"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER']}>
                  <CategoriesPage />
                </RequireRole>
              }
            />
            <Route
              path="/price-history"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER']}>
                  <PriceHistoryPage />
                </RequireRole>
              }
            />
            <Route
              path="/suppliers"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER']}>
                  <SuppliersPage />
                </RequireRole>
              }
            />
            <Route
              path="/expenses"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER']}>
                  <ExpensesPage />
                </RequireRole>
              }
            />
            <Route
              path="/reports"
              element={
                <RequireRole roles={['ADMIN', 'MANAGER']}>
                  <ReportsPage />
                </RequireRole>
              }
            />
            <Route
              path="/users"
              element={
                <RequireRole roles={['ADMIN']}>
                  <UsersPage />
                </RequireRole>
              }
            />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
