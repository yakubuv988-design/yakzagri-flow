import { useCallback, useEffect, useState } from 'react';
import { useWalletStore } from '../stores/walletStore';
import { clearFreighterIdentity } from './useFreighterIdentity';

export interface AuthUser {
  id: string;
  email?: string;
  name?: string;
  role?: string;
}

export interface UseAuthResult {
  user: AuthUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (token: string, user?: AuthUser) => void;
  logout: () => void;
}

const TOKEN_KEY = 'amana_auth_token';
const USER_KEY = 'amana_auth_user';

function readStoredUser(): AuthUser | null {
  try {
    const raw = window.sessionStorage.getItem(USER_KEY) ?? window.localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

function readStoredToken(): string | null {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY) ?? window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function useAuth(): UseAuthResult {
  const [token, setToken] = useState<string | null>(() => readStoredToken());
  const [user, setUser] = useState<AuthUser | null>(() => readStoredUser());
  const [isLoading] = useState(false);

  useEffect(() => {
    setToken(readStoredToken());
    setUser(readStoredUser());
  }, []);

  const login = useCallback((nextToken: string, nextUser?: AuthUser) => {
    try {
      window.sessionStorage.setItem(TOKEN_KEY, nextToken);
      if (nextUser) {
        window.sessionStorage.setItem(USER_KEY, JSON.stringify(nextUser));
      }
    } catch {
      // ignore storage failures
    }
    setToken(nextToken);
    setUser(nextUser ?? null);
  }, []);

  const logout = useCallback(() => {
    try {
      window.sessionStorage.removeItem(TOKEN_KEY);
      window.sessionStorage.removeItem(USER_KEY);
      window.localStorage.removeItem(TOKEN_KEY);
      window.localStorage.removeItem(USER_KEY);
    } catch {
      // ignore storage failures
    }

    // Synchronously clear wallet store across all storage tiers and Freighter identity.
    useWalletStore.getState().disconnect();
    clearFreighterIdentity();

    setToken(null);
    setUser(null);
  }, []);

  return {
    user,
    token,
    isAuthenticated: Boolean(token),
    isLoading,
    login,
    logout,
  };
}

export default useAuth;
