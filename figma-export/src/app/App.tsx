import { BrowserRouter, Routes, Route } from 'react-router';
import { BottomNav } from './components/BottomNav';
import { Home } from './pages/Home';
import { Mission } from './pages/Mission';
import { ScanFlow } from './pages/ScanFlow';
import { Rewards } from './pages/Rewards';
import { Account } from './pages/Account';
import { Game } from './pages/Game';
import { Campaigns } from './pages/Campaigns';
import { Notifications } from './pages/Notifications';
import { Partners } from './pages/Partners';
import { AdminLogin } from './pages/AdminLogin';
import { AdminDashboard } from './pages/AdminDashboard';
import { AdminQR } from './pages/AdminQR';
import { AdminMerchants } from './pages/AdminMerchants';
import { AdminCampaigns } from './pages/AdminCampaigns';
import { AdminMissions } from './pages/AdminMissions';
import { AdminPrizes } from './pages/AdminPrizes';
import { AdminGames } from './pages/AdminGames';
import { AdminAnalytics } from './pages/AdminAnalytics';
import { AdminReports } from './pages/AdminReports';
import { AdminUsers } from './pages/AdminUsers';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Consumer App Routes */}
        <Route
          path="/"
          element={
            <>
              <Home />
              <BottomNav />
            </>
          }
        />
        <Route
          path="/mission"
          element={
            <>
              <Mission />
              <BottomNav />
            </>
          }
        />
        <Route path="/scan" element={<ScanFlow />} />
        <Route
          path="/game"
          element={
            <>
              <Game />
              <BottomNav />
            </>
          }
        />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/partners" element={<Partners />} />
        <Route
          path="/rewards"
          element={
            <>
              <Rewards />
              <BottomNav />
            </>
          }
        />
        <Route
          path="/account"
          element={
            <>
              <Account />
              <BottomNav />
            </>
          }
        />
        <Route
          path="/campaigns"
          element={
            <>
              <Campaigns />
              <BottomNav />
            </>
          }
        />
        <Route path="/campaigns/:id" element={<Campaigns />} />

        {/* Admin Routes */}
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/admin/qr" element={<AdminQR />} />
        <Route path="/admin/merchants" element={<AdminMerchants />} />
        <Route path="/admin/campaigns" element={<AdminCampaigns />} />
        <Route path="/admin/missions" element={<AdminMissions />} />
        <Route path="/admin/prizes" element={<AdminPrizes />} />
        <Route path="/admin/games" element={<AdminGames />} />
        <Route path="/admin/analytics" element={<AdminAnalytics />} />
        <Route path="/admin/reports" element={<AdminReports />} />
        <Route path="/admin/users" element={<AdminUsers />} />
      </Routes>
    </BrowserRouter>
  );
}