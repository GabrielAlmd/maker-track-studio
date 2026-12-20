import { createHashRouter, createRoutesFromElements, RouterProvider, Outlet, Route, Navigate } from 'react-router-dom';
import SoftwareUpdateProvider from './components/SoftwareUpdateProvider';
import DraftProvider from './drafts/DraftProvider';
import { Toaster } from 'react-hot-toast';
import HelpCenter from './help/HelpCenter';
import Layout from './components/layout/Layout';
import Inventory from './pages/Inventory';
import Dashboard from './pages/Dashboard';
import Models from './pages/Models';
import Filaments from './pages/Filaments';
import PrintJobs from './pages/PrintJobs';
import Printers from './pages/Printers';
import Purchases from './pages/Purchases';
import Settings from './pages/Settings';
import Reports from './pages/Reports';
import { routeContributions } from './modules';
import { ThemeProvider } from './contexts/ThemeContext';
import { FeatureProvider } from './contexts/FeatureContext';

function AppContent() {
  return <SoftwareUpdateProvider><DraftProvider>
    <Outlet />
    {/* Toast notifications */}
    <Toaster
      position="top-right"
      toastOptions={{
        duration: 4000,
        style: {
          background: 'var(--surface-raised)',
          color: 'var(--text-primary)',
          border: '1px solid var(--border-default)',
        },
        success: {
          iconTheme: {
            primary: 'var(--color-success)',
            secondary: 'var(--text-on-primary)',
          },
        },
        error: {
          iconTheme: {
            primary: 'var(--color-danger)',
            secondary: 'var(--text-on-primary)',
          },
        },
      }}
    />
  </DraftProvider></SoftwareUpdateProvider>;
}

const router = createHashRouter(createRoutesFromElements(
  <Route element={<AppContent />}>
    {/* Root route redirects to dashboard */}
    <Route
      path="/"
      element={<Navigate to="/dashboard" replace />}
    />

    {/* All dashboard routes use the Layout wrapper */}
    <Route path="/" element={<Layout />}>
      <Route path="dashboard" element={<Dashboard />} />
      <Route path="models" element={<Models />} />
      <Route path="inventory" element={<Inventory />} />
      <Route path="filaments" element={<Filaments />} />
      <Route path="print-jobs" element={<PrintJobs />} />
      <Route path="printers" element={<Printers />} />
      <Route path="purchases" element={<Purchases />} />
      <Route path="reports" element={<Reports />} />
      {routeContributions().map((contribution) => <Route key={`${contribution.moduleId}:${contribution.path}`} path={contribution.path} element={<contribution.Component />} />)}
      <Route path="help/:articleId?/:sectionId?" element={<HelpCenter />} />
      <Route path="settings" element={<Settings />} />
    </Route>

    {/* 404 catch-all route */}
    <Route
      path="*"
      element={<Navigate to="/dashboard" replace />}
    />
  </Route>,
));

function App() {
  return (
    <ThemeProvider>
      <FeatureProvider><RouterProvider router={router} /></FeatureProvider>
    </ThemeProvider>
  );
}

export default App;
