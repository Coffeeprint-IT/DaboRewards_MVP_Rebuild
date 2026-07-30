import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { User, Session } from '@dabo/services';
import { getSession, onAuthChange, signOut as serviceSignOut } from '@dabo/services';

interface AuthState {
  user:    User | null;
  session: Session | null;
  loading: boolean;
}

interface AuthContextValue extends AuthState {
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ user: null, session: null, loading: true });

  useEffect(() => {
    getSession().then(({ session }) => {
      setState({ user: session?.user ?? null, session, loading: false });
    });

    const unsub = onAuthChange((event, session) => {
      setState({ user: session?.user ?? null, session, loading: false });
    });

    return unsub;
  }, []);

  const signOut = async () => {
    await serviceSignOut();
    setState({ user: null, session: null, loading: false });
  };

  return (
    <AuthContext.Provider value={{ ...state, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
