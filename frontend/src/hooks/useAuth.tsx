import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { loginResponseSchema, type LoginRequest, type UserContext } from '@shoppulse/shared';
import { apiFetch, setUnauthorizedHandler } from '../lib/apiClient';
import { clearSession, loadSession, saveSession } from '../lib/session';

interface AuthContextValue {
  user: UserContext | null;
  login: (credentials: LoginRequest) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserContext | null>(() => loadSession()?.user ?? null);

  useEffect(() => {
    // [FLOW 4.14.1] registers the 401 callback used by apiClient: clearing user makes RequireAuth redirect to /login (FLOW 4.14)
    setUnauthorizedHandler(() => setUser(null));
  }, []);

  const login = useCallback(async (credentials: LoginRequest) => {
    // [FLOW 4.2] from Login.tsx:onSubmit; POSTs credentials, validates the reply with loginResponseSchema (shared/src/auth.ts)
    // skipAuthRedirect: a 401 here means wrong password, not an expired session -> lib/apiClient.ts:apiFetch (FLOW 4.3)
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: credentials,
      schema: loginResponseSchema,
      skipAuthRedirect: true,
    });
    // [FLOW 4.7] response {token, user} arrives: persist to sessionStorage -> lib/session.ts:saveSession (FLOW 4.7.1)
    saveSession(res);
    // [FLOW 4.7.2] put user (id, role, ...) in React state; RequireAuth/Login re-render off this -> FLOW 4.8
    setUser(res.user);
  }, []);

  const logout = useCallback(() => {
    clearSession();
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, login, logout }), [user, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
