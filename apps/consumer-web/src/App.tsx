import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider } from './i18n/LanguageContext';
import { BottomNav } from './components/BottomNav';
import { InstallPrompt } from './components/InstallPrompt';
import { OnboardingModal } from './components/OnboardingModal';

// ── Lazy page imports ────────────────────────────────────────────────────────
// Each route is its own chunk — only downloaded when first visited.
const Home          = lazy(() => import('./pages/Home').then(m => ({ default: m.Home })));
const Landing       = lazy(() => import('./pages/Landing').then(m => ({ default: m.Landing })));
const QRDeepLink    = lazy(() => import('./pages/QRDeepLink').then(m => ({ default: m.QRDeepLink })));
const Mission       = lazy(() => import('./pages/Mission').then(m => ({ default: m.Mission })));
const ScanFlow      = lazy(() => import('./pages/ScanFlow').then(m => ({ default: m.ScanFlow })));
const Rewards       = lazy(() => import('./pages/Rewards').then(m => ({ default: m.Rewards })));
const RewardsCatalog = lazy(() => import('./pages/RewardsCatalog').then(m => ({ default: m.RewardsCatalog })));
const Referral      = lazy(() => import('./pages/Referral').then(m => ({ default: m.Referral })));
const Account       = lazy(() => import('./pages/Account').then(m => ({ default: m.Account })));
const Game          = lazy(() => import('./pages/Game').then(m => ({ default: m.Game })));
const Campaigns     = lazy(() => import('./pages/Campaigns').then(m => ({ default: m.Campaigns })));
const Notifications = lazy(() => import('./pages/Notifications').then(m => ({ default: m.Notifications })));
const Partners      = lazy(() => import('./pages/Partners').then(m => ({ default: m.Partners })));
const HowItWorks    = lazy(() => import('./pages/HowItWorks').then(m => ({ default: m.HowItWorks })));
const HowItWorksGuide = lazy(() => import('./pages/HowItWorksGuide').then(m => ({ default: m.HowItWorksGuide })));
const MissionCategory = lazy(() => import('./pages/MissionCategory').then(m => ({ default: m.MissionCategory })));
const PartnerDetail = lazy(() => import('./pages/PartnerDetail').then(m => ({ default: m.PartnerDetail })));
const TierDetail    = lazy(() => import('./pages/TierDetail').then(m => ({ default: m.TierDetail })));
const Login         = lazy(() => import('./pages/Login').then(m => ({ default: m.Login })));
const Register      = lazy(() => import('./pages/Register').then(m => ({ default: m.Register })));
const Offline             = lazy(() => import('./pages/Offline').then(m => ({ default: m.Offline })));
const TransactionHistory  = lazy(() => import('./pages/TransactionHistory').then(m => ({ default: m.TransactionHistory })));

// ── Shared loading spinner ───────────────────────────────────────────────────
const Spinner = () => (
  <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center">
    <div className="w-8 h-8 border-4 border-[#8215E8] border-t-transparent rounded-full animate-spin" />
  </div>
);

// ── Auth-aware route guards ──────────────────────────────────────────────────
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" state={{ returnTo: location.pathname }} replace />;
  return <>{children}</>;
}

/**
 * Smart root route:
 *  – Authenticated   → App Home dashboard (with BottomNav)
 *  – Unauthenticated → Public landing page
 */
function RootRoute() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (user) return <Screen nav><Home /></Screen>;
  return <Screen><Landing /></Screen>;
}

// ── Route tree ───────────────────────────────────────────────────────────────
function AppRoutes() {
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        {/* ── Public ────────────────────────────────────────────────────────── */}
        {/* Smart root: Landing for guests, Home for authenticated users */}
        <Route path="/" element={<RootRoute />} />

        {/* QR deep link — public preview, auth gate at claim step only */}
        <Route path="/q/:serial" element={<Screen><QRDeepLink /></Screen>} />

        {/* Auth */}
        <Route path="/login"    element={<Screen><Login /></Screen>} />
        <Route path="/register" element={<Screen><Register /></Screen>} />

        {/* Offline fallback page */}
        <Route path="/offline" element={<Screen><Offline /></Screen>} />

        {/* ── Public discovery pages ────────────────────────────────────────── */}
        {/* Campaign list is safe to browse publicly; detail (/campaigns/:id)   */}
        {/* stays protected because it shows user tickets + enter actions.       */}
        <Route path="/campaigns" element={<Screen nav><Campaigns /></Screen>} />

        {/* Partners list is purely read-only merchant data — safe to be public */}
        <Route path="/partners"     element={<Screen><Partners /></Screen>} />
        <Route path="/partners/:id" element={<Screen><PartnerDetail /></Screen>} />

        {/* How It Works — public marketing/info page */}
        <Route path="/how-it-works" element={<Screen><HowItWorks /></Screen>} />

        {/* ── Protected — with BottomNav ────────────────────────────────────── */}
        <Route path="/mission"      element={<ProtectedRoute><Screen nav><Mission /></Screen></ProtectedRoute>} />
        <Route path="/missions/:category" element={<ProtectedRoute><Screen><MissionCategory /></Screen></ProtectedRoute>} />
        <Route path="/game"         element={<ProtectedRoute><Screen nav><Game /></Screen></ProtectedRoute>} />
        <Route path="/rewards"      element={<ProtectedRoute><Screen nav><Rewards /></Screen></ProtectedRoute>} />
        <Route path="/rewards/catalog" element={<ProtectedRoute><Screen><RewardsCatalog /></Screen></ProtectedRoute>} />
        <Route path="/referral"     element={<ProtectedRoute><Screen><Referral /></Screen></ProtectedRoute>} />
        <Route path="/account"      element={<ProtectedRoute><Screen nav><Account /></Screen></ProtectedRoute>} />
        <Route path="/tier"         element={<ProtectedRoute><Screen><TierDetail /></Screen></ProtectedRoute>} />
        <Route path="/campaigns/:id" element={<ProtectedRoute><Screen><Campaigns /></Screen></ProtectedRoute>} />

        {/* ── Protected — no BottomNav ──────────────────────────────────────── */}
        <Route path="/scan"          element={<ProtectedRoute><Screen><ScanFlow /></Screen></ProtectedRoute>} />
        <Route path="/notifications" element={<ProtectedRoute><Screen><Notifications /></Screen></ProtectedRoute>} />
        <Route path="/transactions"  element={<ProtectedRoute><Screen><TransactionHistory /></Screen></ProtectedRoute>} />
        <Route path="/how-it-works-guide" element={<ProtectedRoute><Screen><HowItWorksGuide /></Screen></ProtectedRoute>} />
      </Routes>
    </Suspense>
  );
}

/**
 * MobileFrame — on desktop (md+) renders the app inside a phone-sized device
 * frame (iPhone 16 Pro Max ≈ 430×932) that is centred, rounded and clipped,
 * so the browser preview mimics a real mobile viewport instead of a tall,
 * stretched column. On phones (<md) it is a transparent pass-through.
 *
 * The frame is a flex column: the page content (Screen) is the scrollable
 * flex-1 region and the BottomNav is an in-flow flex child that DOCKS to the
 * frame's bottom edge on desktop. No CSS transform is used, so position:fixed
 * overlays still pin to the viewport on real mobile devices.
 */
function MobileFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="md:min-h-screen md:bg-[#8215E8] md:bg-cover md:bg-center md:bg-no-repeat md:bg-fixed md:[background-image:url(/supergraphic-1.svg)] md:flex md:items-center md:justify-center md:py-4">
      <div className="relative flex flex-col w-full min-h-[100dvh] bg-[#F8F9FA] md:min-h-0 md:w-[430px] md:h-[calc(100dvh-2rem)] md:max-h-[932px] md:overflow-hidden md:rounded-[2.75rem] md:shadow-2xl md:ring-1 md:ring-black/10">
        {children}
      </div>
    </div>
  );
}

/**
 * Screen — the scrollable content region inside the device frame. Renders the
 * page as the flex-1 scroll area; when `nav` is set, the BottomNav follows as a
 * sibling flex child so it docks to the frame bottom on desktop (and stays
 * position:fixed on mobile). Fragment children become direct flex items of the
 * MobileFrame's column.
 */
function Screen({ children, nav = false }: { children: React.ReactNode; nav?: boolean }) {
  return (
    <>
      <div className="flex-1 w-full md:min-h-0 md:overflow-y-auto md:scrollbar-hide">
        {children}
      </div>
      {nav && <BottomNav />}
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <LanguageProvider>
          <MobileFrame>
            <AppRoutes />
            <InstallPrompt />
            <OnboardingModal />
          </MobileFrame>
        </LanguageProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
