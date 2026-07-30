// The registration form is now part of the unified onboarding wizard in Login.tsx
// (Phone → OTP → Profile in a single route, so the referral is never lost).
// /register?ref=CODE renders the same wizard — it reads the referral from the
// URL/sessionStorage and advances straight into onboarding.
export { Login as Register } from './Login';
