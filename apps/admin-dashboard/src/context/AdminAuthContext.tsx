import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { User, Session } from '@dabo/services';
import { getSession, onAuthChange, signOut as serviceSignOut } from '@dabo/services';

interface AdminAuthState {
  user:    User    | null;
  session: Session | null;
  loading: boolean;
}

interface AdminAuthContextValue extends AdminAuthState {
  signOut: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AdminAuthState>({ user: null, session: null, loading: true });

  useEffect(() => {
    getSession().then(({ session }) =>
      setState({ user: session?.user ?? null, session, loading: false })
    );
    const unsub = onAuthChange((_event, session) =>
      setState({ user: session?.user ?? null, session, loading: false })
    );
    return unsub;
  }, []);

  const signOut = async () => {
    await serviceSignOut();
    setState({ user: null, session: null, loading: false });
  };

  return (
    <AdminAuthContext.Provider value={{ ...state, signOut }}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  return ctx;
}
