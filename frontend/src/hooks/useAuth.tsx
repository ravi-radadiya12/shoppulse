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
    setUnauthorizedHandler(() => setUser(null));
  }, []);

  const login = useCallback(async (credentials: LoginRequest) => {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: credentials,
      schema: loginResponseSchema,
      skipAuthRedirect: true,
    });
    saveSession(res);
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
