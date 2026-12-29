import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';

const App = lazy(() => import('./App.tsx'));
const AdminPanel = lazy(() => import('./components/AdminPanel.tsx'));

const isAdminRoute =
  typeof window !== 'undefined' &&
  (window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/'));

createRoot(document.getElementById('root')!).render(
  <Suspense
    fallback={
      <div className="min-h-[100dvh] bg-[#F5EFE6] dark:bg-[#0D1118]" aria-busy="true" />
    }
  >
    {isAdminRoute ? <AdminPanel /> : <App />}
  </Suspense>,
);
