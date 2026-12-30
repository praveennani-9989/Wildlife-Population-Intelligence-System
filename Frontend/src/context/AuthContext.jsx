import { useCallback, useEffect, useState } from "react";
import { authAPI, clearAuth, getToken, getUser, saveAuth } from "../services/api";
import { AuthContext } from "./useAuth";

export function AuthProvider({ children }) {
  const [user, setUser]       = useState(getUser);
  const [token, setToken]     = useState(getToken);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token || user) return;
    let active = true;
    authAPI
      .me()
      .then((profile) => {
        if (active) setUser(profile);
      })
      .catch(() => {
        if (active) {
          clearAuth();
          setUser(null);
          setToken(null);
        }
      });
    return () => {
      active = false;
    };
  }, [token, user]);

  const login = useCallback(async (username, password) => {
    setLoading(true);
    try {
      const data = await authAPI.login(username, password);
      saveAuth(data.access_token, data.user);
      setToken(data.access_token);
      setUser(data.user);
      return data;
    } finally {
      setLoading(false);
    }
  }, []);

  const register = useCallback(async (formData) => {
    setLoading(true);
    try {
      return await authAPI.register(formData);
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(() => {
    clearAuth();
    setUser(null);
    setToken(null);
  }, []);

  const isAuthenticated = Boolean(token && user);

  return (
    <AuthContext.Provider value={{ user, token, loading, isAuthenticated, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
