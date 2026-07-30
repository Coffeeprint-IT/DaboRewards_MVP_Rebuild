import {
  LayoutDashboard,
  QrCode,
  Store,
  Trophy,
  Target,
  Gift,
  Gamepad2,
  BarChart3,
  FileText,
  Users,
  LogOut,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';

const menuItems = [
  { icon: LayoutDashboard, label: 'Dashboard', path: '/admin' },
  { icon: QrCode, label: 'QR Management', path: '/admin/qr' },
  { icon: Store, label: 'Merchant Management', path: '/admin/merchants' },
  { icon: Trophy, label: 'Campaign Management', path: '/admin/campaigns' },
  { icon: Target, label: 'Mission Management', path: '/admin/missions' },
  { icon: Gift, label: 'Prize Control', path: '/admin/prizes' },
  { icon: Gamepad2, label: 'Game Control', path: '/admin/games' },
  { icon: BarChart3, label: 'Analytics', path: '/admin/analytics' },
  { icon: FileText, label: 'Reports', path: '/admin/reports' },
  { icon: Users, label: 'Users', path: '/admin/users' },
];

export function AdminSidebar() {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <div
      className="fixed left-0 top-0 bottom-0 w-64 bg-white border-r border-gray-200 flex flex-col"
      style={{
        boxShadow: '2px 0 8px rgba(0, 0, 0, 0.04)',
      }}
    >
      {/* Logo */}
      <div className="p-6 border-b border-gray-200">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#9A4EF9] to-[#6B2CC7]" />
          <div>
            <h1 className="text-gray-900 font-bold text-lg">DaboRewards</h1>
            <p className="text-gray-500 text-xs">Admin Portal</p>
          </div>
        </div>
      </div>

      {/* Menu */}
      <nav className="flex-1 overflow-y-auto p-4">
        <div className="space-y-1">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;

            return (
              <button
                key={item.path}
                onClick={() => navigate(item.path)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${
                  isActive
                    ? 'bg-gradient-to-r from-[#9A4EF9] to-[#6B2CC7] text-white shadow-md'
                    : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                }`}
              >
                <Icon className="w-5 h-5 flex-shrink-0" />
                <span className="font-medium text-sm">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* User & Logout */}
      <div className="p-4 border-t border-gray-200 space-y-2">
        <div className="flex items-center gap-3 p-3 rounded-xl bg-gray-50">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#52B4F7] to-[#2563EB] flex items-center justify-center">
            <Users className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-gray-900 text-sm font-semibold truncate">Admin User</p>
            <p className="text-gray-500 text-xs truncate">admin@dabo.com</p>
          </div>
        </div>
        <button
          onClick={() => navigate('/admin/login')}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span className="font-medium text-sm">Logout</span>
        </button>
      </div>
    </div>
  );
}
