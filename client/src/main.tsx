import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { BarChart3, Briefcase, Home, Inbox, User } from 'lucide-react';
import './index.css';
import { AppProvider, useApp, useT } from './lib/app';
import { Shell, Spinner } from './components/ui';
import Login from './pages/Login';
import CustomerHome from './pages/customer/Home';
import NewJob from './pages/customer/NewJob';
import CustomerJobPage from './pages/customer/JobPage';
import MyJobs from './pages/MyJobs';
import ProFeed from './pages/pro/Feed';
import ProJobPage from './pages/pro/JobPage';
import Earnings from './pages/pro/Earnings';
import Profile from './pages/Profile';
import PublicProfile from './pages/PublicProfile';
import CustomerProfile from './pages/CustomerProfile';
import Verify from './pages/pro/Verify';
import Admin from './pages/Admin';

function CustomerShell({ children, nav = true }: { children: ReactNode; nav?: boolean }) {
  const t = useT();
  return (
    <Shell nav={nav ? [
      { to: '/', icon: <Home className="h-5 w-5" />, label: t('Home', 'Home', 'ہوم') },
      { to: '/jobs', icon: <Briefcase className="h-5 w-5" />, label: t('My jobs', 'Meri jobs', 'میرے کام') },
      { to: '/me', icon: <User className="h-5 w-5" />, label: t('Settings', 'Settings', 'ترتیبات') },
    ] : undefined}>{children}</Shell>
  );
}

function ProShell({ children, nav = true }: { children: ReactNode; nav?: boolean }) {
  const t = useT();
  return (
    <Shell nav={nav ? [
      { to: '/pro', icon: <Inbox className="h-5 w-5" />, label: t('Requests', 'Requests', 'درخواستیں') },
      { to: '/pro/jobs', icon: <Briefcase className="h-5 w-5" />, label: t('My work', 'Mera kaam', 'میرا کام') },
      { to: '/pro/earnings', icon: <BarChart3 className="h-5 w-5" />, label: t('Earnings', 'Kamai', 'کمائی') },
      { to: '/me', icon: <User className="h-5 w-5" />, label: t('Settings', 'Settings', 'ترتیبات') },
    ] : undefined}>{children}</Shell>
  );
}

function AppRoutes() {
  const { me, ready } = useApp();
  if (!ready) return <div className="mx-auto h-full max-w-[440px] bg-paper"><Spinner /></div>;

  return (
    <Routes>
      <Route path="/u/:id" element={<PublicProfile />} />
      {!me ? (
        <Route path="*" element={<Login />} />
      ) : me.role === 'customer' ? (
        <>
          <Route path="/" element={<CustomerShell><CustomerHome /></CustomerShell>} />
          <Route path="/new" element={<CustomerShell nav={false}><NewJob /></CustomerShell>} />
          <Route path="/jobs" element={<CustomerShell><MyJobs /></CustomerShell>} />
          <Route path="/jobs/:id" element={<CustomerShell nav={false}><CustomerJobPage /></CustomerShell>} />
          <Route path="/me" element={<CustomerShell><Profile /></CustomerShell>} />
          {me.isAdmin && <Route path="/admin" element={<CustomerShell><Admin /></CustomerShell>} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </>
      ) : (
        <>
          <Route path="/pro" element={<ProShell><ProFeed /></ProShell>} />
          <Route path="/pro/jobs" element={<ProShell><MyJobs /></ProShell>} />
          <Route path="/pro/jobs/:id" element={<ProShell nav={false}><ProJobPage /></ProShell>} />
          <Route path="/pro/earnings" element={<ProShell><Earnings /></ProShell>} />
          <Route path="/pro/verify" element={<ProShell nav={false}><Verify /></ProShell>} />
          <Route path="/customers/:id" element={<ProShell nav={false}><CustomerProfile /></ProShell>} />
          <Route path="/me" element={<ProShell><Profile /></ProShell>} />
          {me.isAdmin && <Route path="/admin" element={<ProShell><Admin /></ProShell>} />}
          <Route path="*" element={<Navigate to="/pro" replace />} />
        </>
      )}
    </Routes>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AppProvider>
        <AppRoutes />
      </AppProvider>
    </BrowserRouter>
  </StrictMode>,
);
