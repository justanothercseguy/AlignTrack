import React, { createContext, useContext, useState, useEffect } from 'react';
import { User } from '../types';
import { removePushOnLogout } from '../utils/push';
import { getMeApi, loginApi, registerApi } from '../api/auth';

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (credentials: any) => Promise<void>;
  register: (data: any) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(localStorage.getItem('aligntrack_token'));
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const fetchUser = async () => {
    try {
      const storedToken = localStorage.getItem('aligntrack_token');
      if (storedToken && storedToken !== 'undefined' && storedToken !== 'null') {
        const data = await getMeApi();
        setUser(data.user);
      } else {
        localStorage.removeItem('aligntrack_token');
        setToken(null);
        setUser(null);
      }
    } catch (err: any) {
      // Only a rejected token ends the login. A sleeping or restarting server must not.
      if ([401, 404].includes(err.response?.status)) {
        localStorage.removeItem('aligntrack_token');
        setToken(null);
      }
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchUser();
  }, [token]);

  const login = async (credentials: any) => {
    const res = await loginApi(credentials);
    const authData = res.data?.data || res.data;
    const newToken = authData?.token;
    const newUser = authData?.user;
    if (newToken) {
      localStorage.setItem('aligntrack_token', newToken);
      setToken(newToken);
    }
    if (newUser) {
      setUser(newUser);
    }
  };

  const register = async (data: any) => {
    const res = await registerApi(data);
    const authData = res.data?.data || res.data;
    const newToken = authData?.token;
    const newUser = authData?.user;
    if (newToken) {
      localStorage.setItem('aligntrack_token', newToken);
      setToken(newToken);
    }
    if (newUser) {
      setUser(newUser);
    }
  };

  const logout = () => {
    removePushOnLogout(localStorage.getItem('aligntrack_token'));
    localStorage.removeItem('aligntrack_token');
    localStorage.removeItem('aligntrack_active_session');
    setToken(null);
    setUser(null);
  };

  const refreshUser = async () => {
    if (token) {
      const data = await getMeApi();
      setUser(data.user);
    }
  };

  return (
    <AuthContext.Provider value={{ user, token, isLoading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
