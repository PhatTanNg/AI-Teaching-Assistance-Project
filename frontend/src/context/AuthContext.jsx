import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiClient } from '../api/client.js';

const AuthContext = createContext(null);

const AUTH_TOKEN_KEY = 'aita_access_token';
const baseUrl = import.meta.env.VITE_API_BASE_URL ?? (import.meta.env.DEV ? 'http://localhost:5001' : '');

const readStoredToken = () => {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch (error) {
    console.warn('Unable to read stored token:', error);
    return null;
  }
};

export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const isAuthenticated = Boolean(token);

  // On mount: use stored token or silently refresh via cookie
  useEffect(() => {
    const init = async () => {
      const stored = readStoredToken();
      if (stored) {
        setToken(stored);
        return; // fetchProfile will run via the token effect below
      }
      // No stored token — try to get one from the refresh cookie (returning user)
      try {
        const res = await fetch(`${baseUrl}/api/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
        });
        if (res.ok) {
          const { accessToken } = await res.json();
          try { localStorage.setItem(AUTH_TOKEN_KEY, accessToken); } catch (e) { /* ignore */ }
          setToken(accessToken);
          return;
        }
      } catch (_) { /* no cookie or network error — user needs to sign in */ }
      setIsLoading(false);
    };
    init();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchProfile = useCallback(async () => {
    if (!token) {
      setUser(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const response = await apiClient('/api/users/me', {
        method: 'GET',
        token,
      });

      setUser(response.user);
    } catch (error) {
      console.error('Unable to fetch profile:', error);
      // Only clear auth state on 401 (invalid/expired token), not on network errors or 403
      if (error.status === 401) {
        setToken(null);
        try {
          localStorage.removeItem(AUTH_TOKEN_KEY);
        } catch (storageError) {
          console.warn('Unable to clear stored token:', storageError);
        }
      }
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  // Listen for session-expired events dispatched by the API client when refresh fails
  useEffect(() => {
    const handleSessionExpired = () => {
      setToken(null);
      setUser(null);
    };
    window.addEventListener('session-expired', handleSessionExpired);
    return () => window.removeEventListener('session-expired', handleSessionExpired);
  }, []);

  const login = useCallback(({ accessToken }) => {
    setToken(accessToken);
    try {
      localStorage.setItem(AUTH_TOKEN_KEY, accessToken);
    } catch (error) {
      console.warn('Unable to persist token:', error);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch (_) { /* ignore network errors — still clear local state */ }
    setToken(null);
    setUser(null);
    try {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    } catch (error) {
      console.warn('Unable to clear stored token:', error);
    }
  }, []);

  const value = useMemo(
    () => ({
      token,
      user,
      login,
      logout,
      isAuthenticated,
      isLoading,
      refreshProfile: fetchProfile,
    }),
    [token, user, login, logout, isAuthenticated, isLoading, fetchProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
