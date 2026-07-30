import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router';
import { AdminAuthProvider, useAdminAuth } from './context/AdminAuthContext';
import { Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';

// ── Lazy page imports ────────────────────────────────────────────────────────
// Each admin page is its own chunk; recharts only loads when analytics is visited.
const AdminLogin     = lazy(() => import('./pages/AdminLogin').then(m => ({ default: m.AdminLogin })));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard').then(m => ({ default: m.AdminDashboard })));
const AdminQR        = lazy(() => import('./pages/AdminQR').then(m => ({ default: m.AdminQR })));
const AdminMerchants = lazy(() => import('./pages/AdminMerchants').then(m => ({ default: m.AdminMerchants })));
const AdminCampaigns = lazy(() => import('./pages/AdminCampaigns').then(m => ({ default: m.AdminCampaigns })));
const AdminMissions  = lazy(() => import('./pages/AdminMissions').then(m => ({ default: m.AdminMissions })));
const AdminPrizes    = lazy(() => import('./pages/AdminPrizes').then(m => ({ default: m.AdminPrizes })));
const AdminRedemptions = lazy(() => import('./pages/AdminRedemptions').then(m => ({ default: m.AdminRedemptions })));
const AdminReferrals   = lazy(() => import('./pages/AdminReferrals').then(m => ({ default: m.AdminReferrals })));
const AdminGames     = lazy(() => import('./pages/AdminGames').then(m => ({ default: m.AdminGames })));
const AdminMerchantGames = lazy(() => import('./pages/AdminMerchantGames').then(m => ({ default: m.AdminMerchantGames })));
const AdminFeedback  = lazy(() => import('./pages/AdminFeedback').then(m => ({ default: m.AdminFeedback })));
const AdminAnalytics = lazy(() => import('./pages/AdminAnalytics').then(m => ({ default: m.AdminAnalytics })));
const AdminReports   = lazy(() => import('./pages/AdminReports').then(m => ({ default: m.AdminReports })));
const AdminUsers     = lazy(() => import('./pages/AdminUsers').then(m => ({ default: m.AdminUsers })));
const AdminAds       = lazy(() => import('./pages/AdminAds').then(m => ({ default: m.AdminAds })));
const AdminTiers     = lazy(() => import('./pages/AdminTiers').then(m => ({ default: m.AdminTiers })));

// ── Shared loading spinner ───────────────────────────────────────────────────
const Spinner = () => (
  <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center">
    <Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" />
  </div>
);

// ── Auth guard ───────────────────────────────────────────────────────────────
function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAdminAuth();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/admin/login" replace />;
  return <>{children}</>;
}

// ── Route tree ───────────────────────────────────────────────────────────────
function AppRoutes() {
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route path="/admin/login"     element={<AdminLogin />} />
        <Route path="/admin"           element={<ProtectedRoute><AdminDashboard /></ProtectedRoute>} />
        <Route path="/admin/qr"        element={<ProtectedRoute><AdminQR /></ProtectedRoute>} />
        <Route path="/admin/merchants" element={<ProtectedRoute><AdminMerchants /></ProtectedRoute>} />
        <Route path="/admin/campaigns" element={<ProtectedRoute><AdminCampaigns /></ProtectedRoute>} />
        <Route path="/admin/missions"  element={<ProtectedRoute><AdminMissions /></ProtectedRoute>} />
        <Route path="/admin/prizes"    element={<ProtectedRoute><AdminPrizes /></ProtectedRoute>} />
        <Route path="/admin/redemptions" element={<ProtectedRoute><AdminRedemptions /></ProtectedRoute>} />
        <Route path="/admin/referrals"  element={<ProtectedRoute><AdminReferrals /></ProtectedRoute>} />
        <Route path="/admin/games"     element={<ProtectedRoute><AdminGames /></ProtectedRoute>} />
        <Route path="/admin/merchant-games" element={<ProtectedRoute><AdminMerchantGames /></ProtectedRoute>} />
        <Route path="/admin/feedback"  element={<ProtectedRoute><AdminFeedback /></ProtectedRoute>} />
        <Route path="/admin/analytics" element={<ProtectedRoute><AdminAnalytics /></ProtectedRoute>} />
        <Route path="/admin/reports"   element={<ProtectedRoute><AdminReports /></ProtectedRoute>} />
        <Route path="/admin/users"     element={<ProtectedRoute><AdminUsers /></ProtectedRoute>} />
        <Route path="/admin/ads"       element={<ProtectedRoute><AdminAds /></ProtectedRoute>} />
        <Route path="/admin/tiers"     element={<ProtectedRoute><AdminTiers /></ProtectedRoute>} />
        <Route path="/" element={<Navigate to="/admin" replace />} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AdminAuthProvider>
        <AppRoutes />
      </AdminAuthProvider>
    </BrowserRouter>
  );
}
