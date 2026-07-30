import { useNavigate } from 'react-router';
import { useTranslation } from '../i18n/LanguageContext';

/**
 * Persistent floating "play" affordance on Home. Games live in the Mission page;
 * this just hooks the user toward them. The mascot bobs gently and pulses a ring
 * so it reads as an interactive game app, not a static loyalty card.
 */
export function FloatingGameButton() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  return (
    <button
      onClick={() => navigate('/mission?section=games')}
      aria-label={t('home.playGames')}
      className="fixed right-4 bottom-24 z-40 md:absolute group"
    >
      <span className="absolute inset-0 rounded-full bg-[#FEBF46]/50 animate-ping" />
      <span className="relative flex items-center justify-center w-16 h-16 rounded-full bg-gradient-to-br from-[#FEBF46] to-[#F59E0B] shadow-lg shadow-amber-500/40 animate-[gameBob_2.4s_ease-in-out_infinite]">
        <img src="/mascot/console.svg" alt="" draggable={false} className="w-12 h-12 object-contain drop-shadow" />
      </span>
      <span className="absolute -top-2 -right-1 px-1.5 py-0.5 rounded-full bg-[#FC6868] text-white text-[10px] font-extrabold shadow">
        {t('home.playTag')}
      </span>
    </button>
  );
}
