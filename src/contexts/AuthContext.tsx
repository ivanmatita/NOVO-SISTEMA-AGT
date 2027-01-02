import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { User, AuthContextType } from '../types';
import { authService, POST_LOGIN_REDIRECT_KEY } from '../services/authService';
import { clearTenantCache } from '../lib/tenantDataLoader';
import { realtimeManager } from '../lib/realtimeManager';
import { resetRealtime } from '../hooks/useRealtime';
import { supabase } from '../lib/supabase';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const isResetPath = window.location.pathname === '/reset-password' || window.location.pathname === '/criar-palavra-passe';
    const hasRecoveryHash = window.location.hash.includes('type=recovery') || window.location.hash.includes('type=invite');
    return isResetPath || hasRecoveryHash;
  });
  const userRef = useRef<User | null>(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    let mounted = true;
    let lastHandledSessionId: string | null = null;
    let initialLoadResolved = false;

    const initAuth = async () => {
      try {
        if (typeof window !== 'undefined') {
          const params = new URLSearchParams(window.location.search);
          const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
          const code = params.get('code');
          const tokenHash = params.get('token_hash');
          const tokenType = (params.get('type') || hashParams.get('type') || '').toLowerCase();
          const accessToken = hashParams.get('access_token');
          const refreshToken = hashParams.get('refresh_token');

          if (code) {
            const { error: codeErr } = await supabase.auth.exchangeCodeForSession(code);
            if (!codeErr && (tokenType === 'recovery' || tokenType === 'invite' || window.location.pathname === '/reset-password' || window.location.pathname === '/criar-palavra-passe')) {
              if (mounted) setIsPasswordRecovery(true);
            }
            if (codeErr) console.warn('[AuthContext] exchangeCodeForSession falhou:', codeErr.message);
          } else if (tokenHash && (tokenType === 'recovery' || tokenType === 'invite' || tokenType === 'signup')) {
            const { error: otpErr } = await supabase.auth.verifyOtp({
              token_hash: tokenHash,
              type: tokenType as 'recovery' | 'invite' | 'signup'
            });
            if (!otpErr && (tokenType === 'recovery' || tokenType === 'invite')) {
              if (mounted) setIsPasswordRecovery(true);
            }
            if (otpErr) console.warn('[AuthContext] verifyOtp falhou:', otpErr.message);
          } else if (accessToken && refreshToken) {
            const { error: sessErr } = await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken
            });
            if (!sessErr && (tokenType === 'recovery' || tokenType === 'invite' || window.location.pathname === '/reset-password' || window.location.pathname === '/criar-palavra-passe')) {
              if (mounted) setIsPasswordRecovery(true);
            }
            if (sessErr) console.warn('[AuthContext] setSession a partir da URL falhou:', sessErr.message);
          }
        }

        const session = await authService.getSessionSafe();
        lastHandledSessionId = session?.access_token || null;
        const currentUser = session ? await authService.getCurrentUser() : null;
        if (mounted) {
          userRef.current = currentUser;
          setUser(currentUser);
        }
      } catch (err) {
        console.error('Erro ao inicializar autenticação:', err);
        if (mounted) {
          userRef.current = null;
          setUser(null);
        }
      } finally {
        initialLoadResolved = true;
        if (mounted) {
          setLoading(false);
        }
      }
    };

    const { data: { subscription } } = authService.onAuthStateChange(async (event, session) => {
      console.log('Evento Auth Detectado:', event);
      if (!mounted) return;

      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }

      if (event === 'SIGNED_OUT' || !session) {
        lastHandledSessionId = null;
        if (event === 'SIGNED_OUT') {
          clearTenantCache();
          realtimeManager.unsubscribeAll().catch(() => {});
          resetRealtime();
          try {
            localStorage.removeItem('companyLogo');
            localStorage.removeItem('profileImg');
          } catch {}
        }
        if (event === 'SIGNED_OUT' || initialLoadResolved) {
          userRef.current = null;
          setUser(null);
        }
        return;
      }

      // Evita que INITIAL_SESSION dispare consultas concorrentes antes da hidratação inicial coordenada por initAuth
      if (event === 'INITIAL_SESSION' && !initialLoadResolved) {
        return;
      }

      const sessionId = session?.access_token || null;
      if (event === 'INITIAL_SESSION' && sessionId === lastHandledSessionId) {
        return;
      }
      if (sessionId === lastHandledSessionId && userRef.current?.id === session?.user?.id && userRef.current?.empresa_id) {
        return;
      }
      lastHandledSessionId = sessionId;

      try {
        if (event === 'TOKEN_REFRESHED' && userRef.current?.id === session.user?.id && userRef.current?.empresa_id) {
          return;
        }
        const curr = await authService.getCurrentUser();
        if (mounted && curr) {
          const isAccountSwitch = Boolean(
            userRef.current?.id !== curr.id ||
            userRef.current?.empresa_id !== curr.empresa_id
          );
          if (event === 'SIGNED_IN' && isAccountSwitch) {
            try {
              sessionStorage.setItem(POST_LOGIN_REDIRECT_KEY, '1');
              window.history.replaceState(null, '', '#dashboard');
            } catch {}
          }
          userRef.current = curr;
          setUser(curr);
        } else if (mounted && !curr) {
          clearTenantCache();
          userRef.current = null;
          setUser(null);
        }
      } catch (err) {
        console.error('[AuthContext] Erro ao processar mudança de estado de autenticação:', err);
        if (mounted && !userRef.current) {
          setUser(null);
        }
      }
    });

    initAuth();

    const handleAccountBlocked = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (mounted) {
        clearTenantCache();
        userRef.current = null;
        setUser(null);
        setError(typeof detail === 'string' ? detail : 'O seu acesso foi bloqueado. Contacte o administrador.');
      }
    };
    window.addEventListener('auth_account_blocked', handleAccountBlocked);

    return () => {
      mounted = false;
      subscription.unsubscribe();
      window.removeEventListener('auth_account_blocked', handleAccountBlocked);
    };
  }, []);

  const login = async (email: string, password: string) => {
    setLoading(true);
    setError(null);
    try {
      clearTenantCache();
      userRef.current = null;
      setUser(null);
      const loggedUser = await authService.login(email, password);
      try {
        sessionStorage.setItem(POST_LOGIN_REDIRECT_KEY, '1');
        sessionStorage.removeItem('active_session_exercise_year');
        localStorage.removeItem('imatec_exercise_year');
        localStorage.removeItem('fiscalYear');
        localStorage.removeItem('user_manually_switched_year');
        (window as any).__IMATEC_ACTIVE_SUBTAB__ = null;
        if (typeof window !== 'undefined') {
          window.history.replaceState(null, '', '#dashboard');
        }
      } catch {}
      userRef.current = loggedUser;
      setUser(loggedUser);
      window.dispatchEvent(new CustomEvent('auth_login_reset_exercise'));
    } catch (err: any) {
      setError(err.message || 'Erro ao entrar');
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const register = async (formData: any) => {
    setLoading(true);
    setError(null);
    try {
      clearTenantCache();
      const newUser = await authService.registerCompany(formData);
      if (newUser) {
        try {
          sessionStorage.setItem(POST_LOGIN_REDIRECT_KEY, '1');
          (window as any).__IMATEC_ACTIVE_SUBTAB__ = null;
          if (typeof window !== 'undefined') {
            window.history.replaceState(null, '', '#dashboard');
          }
        } catch {}
        userRef.current = newUser;
        setUser(newUser);
      }
    } catch (err: any) {
      setError(err.message || 'Erro ao registar');
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    setLoading(true);
    try {
      await authService.logout();
      clearTenantCache();
      await realtimeManager.unsubscribeAll().catch(() => {});
      resetRealtime();
      try { (supabase as any).removeAllChannels?.(); } catch {}
      userRef.current = null;
      setUser(null);
      try {
        (window as any).__IMATEC_ACTIVE_SUBTAB__ = null;
        sessionStorage.removeItem(POST_LOGIN_REDIRECT_KEY);
        localStorage.removeItem('companyLogo');
        localStorage.removeItem('profileImg');
        sessionStorage.removeItem('active_session_exercise_year');
        localStorage.removeItem('imatec_exercise_year');
        localStorage.removeItem('fiscalYear');
        localStorage.removeItem('user_manually_switched_year');
        if (typeof window !== 'undefined') {
          window.history.replaceState(null, '', '#login');
        }
      } catch {}
      window.dispatchEvent(new CustomEvent('auth_login_reset_exercise'));
    } catch (err) {
      console.error('Erro ao sair:', err);
    } finally {
      setLoading(false);
    }
  };

  const forgotPassword = async (email: string) => {
    setError(null);
    try {
      await authService.forgotPassword(email);
    } catch (err: any) {
      setError(err.message || 'Erro ao solicitar recuperação');
      throw err;
    }
  };

  const updatePassword = async (password: string) => {
    setError(null);
    try {
      await authService.updatePassword(password);
    } catch (err: any) {
      setError(err.message || 'Erro ao atualizar senha');
      throw err;
    }
  };

  const refreshUser = async () => {
    try {
      const curr = await authService.getCurrentUser();
      userRef.current = curr;
      setUser(curr);
    } catch (err) {
      console.error('Erro ao atualizar usuário:', err);
    }
  };

  const switchCompanyAccess = async (accessId: string | null): Promise<{ success: boolean; message?: string }> => {
    const { fetchWithAuth } = await import('../lib/fetchWithAuth');
    const endpoint = accessId ? '/api/acessos/switch' : '/api/acessos/reset';
    const res = await fetchWithAuth(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(accessId ? { access_id: accessId } : { target: 'principal' })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success) {
      throw new Error(data?.error || 'Não foi possível alternar para a empresa seleccionada.');
    }

    // Limpar caches e canais Realtime da empresa anterior sem terminar a sessão
    clearTenantCache();
    await realtimeManager.unsubscribeAll().catch(() => {});
    resetRealtime();
    try {
      (supabase as any).removeAllChannels?.();
      localStorage.removeItem('companyLogo');
      localStorage.removeItem('profileImg');
      (window as any).__IMATEC_ACTIVE_SUBTAB__ = null;
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', '#dashboard');
      }
    } catch {}

    const curr = await authService.getCurrentUser();
    if (!curr) {
      throw new Error('Não foi possível recarregar o contexto da nova empresa.');
    }
    userRef.current = curr;
    setUser(curr);
    try {
      window.dispatchEvent(new CustomEvent('tenant_context_switched', {
        detail: { empresa_id: curr.empresa_id, is_switched_context: Boolean(curr.is_switched_context) }
      }));
    } catch {}

    return { success: true, message: data.message };
  };

  const clearPasswordRecovery = () => {
    setIsPasswordRecovery(false);
    if (typeof window !== 'undefined' && window.location.pathname === '/reset-password') {
      window.history.replaceState(null, '', '/#login');
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, forgotPassword, updatePassword, error, refreshUser, switchCompanyAccess, isPasswordRecovery, clearPasswordRecovery }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    console.warn('[useAuth] Contexto ainda não inicializado ou fora do Provider.');
    return {
      user: null,
      loading: true,
      login: async () => {},
      register: async () => {},
      logout: async () => {},
      forgotPassword: async () => {},
      updatePassword: async () => {},
      error: null,
      refreshUser: async () => {},
      switchCompanyAccess: async () => ({ success: false }),
      isPasswordRecovery: false,
      clearPasswordRecovery: () => {}
    };
  }
  return context;
};
