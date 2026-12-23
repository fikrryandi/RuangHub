import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getStoredToken, onUnauthorized, setStoredToken } from '../services/api';

const AuthContext = createContext(null);
const USER_CACHE_KEY = 'ruanghub_user_profile';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem(USER_CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(() => Boolean(getStoredToken()));

  const clearSession = useCallback(() => {
    setStoredToken('');
    setUser(null);
    try {
      localStorage.removeItem(USER_CACHE_KEY);
    } catch {
      // Abaikan
    }
  }, []);

  useEffect(() => {
    onUnauthorized(() => {
      clearSession();
    });

    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    api
      .me()
      .then((res) => {
        if (!cancelled && res.user) {
          setUser(res.user);
          localStorage.setItem(USER_CACHE_KEY, JSON.stringify(res.user));
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearSession();
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  const login = async (username, password) => {
    const res = await api.login(username, password);
    setStoredToken(res.token);
    setUser(res.user);
    try {
      localStorage.setItem(USER_CACHE_KEY, JSON.stringify(res.user));
    } catch {
      // Abaikan
    }
    return res.user;
  };

  const updateUserProfile = useCallback((nextUser) => {
    setUser(nextUser);
    try {
      localStorage.setItem(USER_CACHE_KEY, JSON.stringify(nextUser));
    } catch {
      // Abaikan
    }
  }, []);

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // Tetap lanjut hapus sesi lokal
    } finally {
      clearSession();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user && getStoredToken()),
        isSuperAdmin: user?.role === 'superadmin',
        isAdmin: user?.role === 'admin' || user?.role === 'superadmin',
        isOb: user?.role === 'tkc' || user?.role === 'ob',
        isTkc: user?.role === 'tkc' || user?.role === 'ob',
        login,
        logout,
        updateUserProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus digunakan di dalam AuthProvider');
  return ctx;
}
