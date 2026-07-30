import { UserPlus, ScanLine, Zap, Ticket, Gift } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface HowItWorksStep {
  n:           string;
  title:       string;
  description: string;
  icon:        LucideIcon;
  color:       string;
  bg:          string;
}

/**
 * Single source of truth for the onboarding flow.
 * Consumed by both the dedicated /how-it-works page (full layout) and the
 * landing page "How It Works" section (compact layout) — so there is only
 * ONE definition of the 5-step flow, never two divergent versions.
 */
export const HOW_IT_WORKS_STEPS: HowItWorksStep[] = [
  {
    n: '01',
    title: 'Register an account',
    description: 'Sign up free with your phone number in seconds. Add your name and date of birth to personalise your profile — no credit card required.',
    icon: UserPlus,
    color: '#8215E8',
    bg: '#F3ECFF',
  },
  {
    n: '02',
    title: 'Scan merchant QR codes',
    description: 'Find a Dabo QR on the Dabobox packaging from a participating merchant, scratch the PIN, and scan it with the app to register your visit.',
    icon: ScanLine,
    color: '#52B4F7',
    bg: '#EFF8FF',
  },
  {
    n: '03',
    title: 'Earn tokens',
    description: 'Every scan earns tokens and stamps. Your tokens are multiplied by your loyalty tier — the more you scan, the faster you climb.',
    icon: Zap,
    color: '#FEBF46',
    bg: '#FFF9EC',
  },
  {
    n: '04',
    title: 'Join campaigns',
    description: 'Use the tickets you collect to enter live prize campaigns for a chance to win exclusive rewards and experiences.',
    icon: Ticket,
    color: '#FC6868',
    bg: '#FFF0F0',
  },
  {
    n: '05',
    title: 'Redeem rewards',
    description: 'Spend your points in the rewards catalogue to redeem vouchers, perks, and prizes. Earn points from missions, campaigns, and Spin & Win.',
    icon: Gift,
    color: '#4ADE80',
    bg: '#ECFDF3',
  },
];
