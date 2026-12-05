import { Route, Routes } from 'react-router';
import { RequireAuth } from './components/RequireAuth';
import { AppShell } from './components/layout/AppShell';
import { Customers } from './pages/Customers';
import { Dashboard } from './pages/Dashboard';
import { Knowledge } from './pages/Knowledge';
import { Login } from './pages/Login';
import { NotFound } from './pages/NotFound';
import { Orders } from './pages/Orders';
import { Products } from './pages/Products';
import { Reports } from './pages/Reports';
import { Support } from './pages/Support';

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route index element={<Dashboard />} />
          <Route path="orders" element={<Orders />} />
          <Route path="products" element={<Products />} />
          <Route path="reports" element={<Reports />} />
          <Route path="knowledge" element={<Knowledge />} />
          <Route element={<RequireAuth role="admin" />}>
            <Route path="customers" element={<Customers />} />
            <Route path="support" element={<Support />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
