import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api, setCsrfToken } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    try {
      const result = await api.get('/auth/me');
      setUser(result.user);
      setCsrfToken(result.csrfToken);
      return result.user;
    } catch {
      setUser(null);
      setCsrfToken('');
      return null;
    } finally { setLoading(false); }
  };

  useEffect(() => { refresh(); }, []);

  const login = async (credentials) => {
    const result = await api.post('/auth/login', credentials);
    setUser(result.user);
    setCsrfToken(result.csrfToken);
    return result.user;
  };
  const register = async (details) => {
    const result = await api.post('/auth/register', details);
    setUser(result.user);
    setCsrfToken(result.csrfToken);
    return result.user;
  };
  const updateProfile = async (changes) => {
    const result = await api.patch('/auth/me', changes);
    setUser(result.user);
    return result.user;
  };
  const changePassword = async (values) => {
    const result = await api.patch('/auth/password', values);
    setCsrfToken(result.csrfToken);
    return result;
  };
  const logout = async () => {
    try { await api.post('/auth/logout', {}); }
    finally { setUser(null); setCsrfToken(''); }
  };

  const value = useMemo(() => ({ user, loading, login, register, logout, refresh, updateProfile, changePassword }), [user, loading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider.');
  return context;
}
