import { Home, Target, QrCode, Gift, User, Bell } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router';
import { useTranslation } from '../i18n/LanguageContext';

export function BottomNav() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();

  const navItems = [
    { icon: Home, label: t('nav.home'), path: '/' },
    { icon: Target, label: t('nav.mission'), path: '/mission' },
    { icon: QrCode, label: t('nav.scan'), path: '/scan' },
    { icon: Gift, label: t('nav.rewards'), path: '/rewards' },
    { icon: User, label: t('nav.account'), path: '/account' },
  ];

  return (
    <div
      className="fixed bottom-0 left-0 right-0 md:static md:flex-shrink-0 bg-white/98 backdrop-blur-xl border-t border-gray-200 safe-area-inset-bottom z-50"
      style={{
        boxShadow: '0 -2px 16px rgba(0, 0, 0, 0.08)',
      }}
    >
      <div className="max-w-[428px] mx-auto px-4 py-3">
        <div className="flex items-center justify-around">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            const isScan = item.path === '/scan';

            if (isScan) {
              return (
                <button
                  key={item.path}
                  onClick={() => navigate(item.path)}
                  className="relative -mt-8"
                >
                  <div
                    className="w-16 h-16 rounded-full bg-gradient-to-br from-[#FEBF46] to-[#F59E0B] flex items-center justify-center shadow-lg"
                    style={{
                      boxShadow: '0 8px 24px rgba(254, 191, 70, 0.4)',
                    }}
                  >
                    <Icon className="w-7 h-7 text-white" />
                  </div>
                </button>
              );
            }

            return (
              <button
                key={item.path}
                onClick={() => navigate(item.path)}
                className="flex flex-col items-center gap-1 py-2 px-3 transition-colors"
              >
                <Icon
                  className={`w-6 h-6 transition-colors ${
                    isActive ? 'text-[#8215E8]' : 'text-gray-400'
                  }`}
                />
                <span
                  className={`text-xs transition-colors ${
                    isActive ? 'text-[#8215E8]' : 'text-gray-400'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
