import { userContextSchema, type UserContext } from '@shoppulse/shared';
import { clearChats } from './chatHistory';
import { clearSupportHistory } from './supportHistory';

const TOKEN_KEY = 'shoppulse.token';
const USER_KEY = 'shoppulse.user';

export interface Session {
  token: string;
  user: UserContext;
}

/** The token lives in sessionStorage only (decision D9): it ends with the tab. */
export function loadSession(): Session | null {
  const token = sessionStorage.getItem(TOKEN_KEY);
  const rawUser = sessionStorage.getItem(USER_KEY);
  if (!token || !rawUser) return null;
  try {
    const user = userContextSchema.parse(JSON.parse(rawUser));
    return { token, user };
  } catch {
    clearSession();
    return null;
  }
}

// [FLOW 4.7.1] from useAuth.login: token + user go to sessionStorage (tab-scoped, gone on tab close); getToken() feeds apiFetch's Bearer header (FLOW 4.3.1)
export function saveSession(session: Session): void {
  sessionStorage.setItem(TOKEN_KEY, session.token);
  sessionStorage.setItem(USER_KEY, JSON.stringify(session.user));
}

// [FLOW 4.14.2] called on logout and on any 401 from apiClient (4.14): removes token+user and saved chat/support history so data never outlives the user
export function clearSession(): void {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
  // Saved chats hold business data: they must not outlive the signed-in user.
  clearChats();
  clearSupportHistory();
}

export function getToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}
