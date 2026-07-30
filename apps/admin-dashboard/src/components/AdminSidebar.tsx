import {
  LayoutDashboard,
  QrCode,
  Store,
  Trophy,
  Target,
  Gift,
  Gamepad2,
  Dices,
  MessageSquare,
  BarChart3,
  FileText,
  Users,
  LogOut,
  Megaphone,
  Menu,
  X,
  Layers,
  Ticket,
  UserPlus,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import { useAdminAuth } from '../context/AdminAuthContext';
import { useState, useEffect } from 'react';
import { getUnreadFeedbackCount } from '@dabo/services';

// Grouped into sections so the nav stays scannable as features grow.
const menuSections = [
  {
    title: 'Overview',
    items: [
      { icon: LayoutDashboard, label: 'Dashboard', path: '/admin' },
      { icon: BarChart3,       label: 'Analytics', path: '/admin/analytics' },
      { icon: FileText,        label: 'Reports',   path: '/admin/reports' },
      { icon: MessageSquare,   label: 'Feedback',  path: '/admin/feedback' },
    ],
  },
  {
    title: 'QR & Partners',
    items: [
      { icon: QrCode, label: 'QR Management',      path: '/admin/qr' },
      { icon: Store,  label: 'Partner Management', path: '/admin/merchants' },
    ],
  },
  {
    title: 'Engagement',
    items: [
      { icon: Trophy,   label: 'Campaigns',      path: '/admin/campaigns' },
      { icon: Target,   label: 'Missions',       path: '/admin/missions' },
      { icon: Gamepad2, label: 'Game Control',   path: '/admin/games' },
      { icon: Dices,    label: 'Merchant Games', path: '/admin/merchant-games' },
    ],
  },
  {
    title: 'Rewards & Loyalty',
    items: [
      { icon: Gift,      label: 'Reward Control', path: '/admin/prizes' },
      { icon: Ticket,    label: 'Redemptions',    path: '/admin/redemptions' },
      { icon: Megaphone, label: 'Sponsored Ads',  path: '/admin/ads' },
      { icon: Layers,    label: 'Tier Management',path: '/admin/tiers' },
    ],
  },
  {
    title: 'People',
    items: [
      { icon: Users,    label: 'Users',     path: '/admin/users' },
      { icon: UserPlus, label: 'Referrals', path: '/admin/referrals' },
    ],
  },
];

export function AdminSidebar() {
  const location  = useLocation();
  const navigate  = useNavigate();
  const { user, signOut } = useAdminAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [feedbackUnread, setFeedbackUnread] = useState(0);

  useEffect(() => {
    getUnreadFeedbackCount().then(setFeedbackUnread).catch(() => {});
  }, [location.pathname]);

  const handleLogout = async () => {
    await signOut();
    navigate('/admin/login');
  };

  const handleNav = (path: string) => {
    navigate(path);
    setMobileOpen(false);
  };

  const displayEmail = user?.email ?? 'Admin';
  const displayName  = user?.user_metadata?.full_name as string | undefined ?? displayEmail.split('@')[0];

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className="p-6 border-b border-gray-200 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#8215E8] to-[#5B0EA6]" />
          <div>
            <h1 className="text-gray-900 font-bold text-lg">DaboRewards</h1>
            <p className="text-gray-500 text-xs">Admin Portal</p>
          </div>
        </div>
        {/* Close button on mobile */}
        <button
          className="md:hidden p-2 rounded-lg hover:bg-gray-100"
          onClick={() => setMobileOpen(false)}
        >
          <X className="w-5 h-5 text-gray-600" />
        </button>
      </div>

      {/* Menu */}
      <nav className="flex-1 overflow-y-auto p-4 space-y-5">
        {menuSections.map((section) => (
          <div key={section.title}>
            <p className="px-4 mb-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-400">{section.title}</p>
            <div className="space-y-1">
              {section.items.map((item) => {
                const Icon     = item.icon;
                const isActive = location.pathname === item.path;
                return (
                  <button
                    key={item.path}
                    onClick={() => handleNav(item.path)}
                    className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl transition-all ${
                      isActive
                        ? 'bg-gradient-to-r from-[#8215E8] to-[#5B0EA6] text-white shadow-md'
                        : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                    }`}
                  >
                    <Icon className="w-5 h-5 flex-shrink-0" />
                    <span className="font-medium text-sm">{item.label}</span>
                    {item.path === '/admin/feedback' && feedbackUnread > 0 && (
                      <span className={`ml-auto min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center ${isActive ? 'bg-white text-[#8215E8]' : 'bg-[#FC6868] text-white'}`}>
                        {feedbackUnread}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* User & Logout */}
      <div className="p-4 border-t border-gray-200 space-y-2">
        <div className="flex items-center gap-3 p-3 rounded-xl bg-gray-50">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#8215E8] to-[#5B0EA6] flex items-center justify-center flex-shrink-0">
            <span className="text-white font-bold text-sm">{displayName.charAt(0).toUpperCase()}</span>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-gray-900 text-sm font-semibold truncate capitalize">{displayName}</p>
            <p className="text-gray-500 text-xs truncate">{displayEmail}</p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span className="font-medium text-sm">Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar — hidden on mobile */}
      <div
        className="hidden md:flex fixed left-0 top-0 bottom-0 w-64 bg-white border-r border-gray-200 flex-col"
        style={{ boxShadow: '2px 0 8px rgba(0,0,0,0.04)' }}
      >
        {sidebarContent}
      </div>

      {/* Mobile top bar */}
      <div className="md:hidden fixed top-0 left-0 right-0 z-40 bg-white border-b border-gray-200 px-4 py-3 flex items-center gap-3" style={{ boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
        <button
          onClick={() => setMobileOpen(true)}
          className="p-2 rounded-lg hover:bg-gray-100"
        >
          <Menu className="w-5 h-5 text-gray-700" />
        </button>
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#8215E8] to-[#5B0EA6]" />
          <span className="text-gray-900 font-bold text-sm">DaboRewards Admin</span>
        </div>
      </div>

      {/* Mobile drawer overlay */}
      {mobileOpen && (
        <>
          <div
            className="md:hidden fixed inset-0 z-40 bg-black/40"
            onClick={() => setMobileOpen(false)}
          />
          <div
            className="md:hidden fixed left-0 top-0 bottom-0 z-50 w-72 bg-white flex flex-col"
            style={{ boxShadow: '4px 0 16px rgba(0,0,0,0.12)' }}
          >
            {sidebarContent}
          </div>
        </>
      )}
    </>
  );
}
