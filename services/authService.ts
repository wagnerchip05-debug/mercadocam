import { AuthUser, RegisteredUser } from '../types';

const USER_STORAGE_KEY = 'mercadoCam_loggedInUser';
const USERS_STORAGE_KEY = 'mercadoCam_registeredUsers';

// 👉 URL da sua API no Cloud Run
const API_BASE = 'https://mercadocam-api-331743277666.us-west1.run.app';

type AuthResult = { success: boolean; user?: AuthUser; message?: string };

export const authService = {
  // Recupera a sessão atual (usuário logado)
  getSession: (): AuthUser | null => {
    try {
      const stored = localStorage.getItem(USER_STORAGE_KEY);
      return stored ? JSON.parse(stored) : null;
    } catch (e) {
      console.error("Erro ao recuperar sessão:", e);
      return null;
    }
  },

  // ⚡️ NOVO: sincroniza o usuário logado com o backend
  syncSessionFromBackend: async (): Promise<AuthUser | null> => {
    const session = authService.getSession();
    if (!session?.email) return null;

    try {
      const res = await fetch(
        `${API_BASE}/user/by-email?email=${encodeURIComponent(session.email)}`,
        {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        }
      );

      // Evita crash se o backend retornar HTML (ex: 404, 500)
      const data = await res.json().catch(() => null);

      if (!res.ok || !data || data.ok === false) {
        // Silencioso ou warning leve
        return session;
      }

      const rawUser = data.user || data;

      const planType =
        rawUser.planType ||
        rawUser.plan_type ||
        session.planType ||
        'free';

      const planStatus =
        rawUser.planStatus ||
        rawUser.plan_status ||
        session.planStatus ||
        'inactive';

      const periodEnd =
        rawUser.periodEnd ||
        rawUser.period_end ||
        session.periodEnd ||
        null;

      const freeConsumed =
        (rawUser.freeConsumed ??
         rawUser.free_consumed ??
         session.freeConsumed) ?? false;

      const updatedSession: AuthUser = {
        ...session,
        email: rawUser.email || session.email,
        name: rawUser.name ?? session.name,
        planType,
        planStatus,
        periodEnd,
        freeConsumed,
      };

      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(updatedSession));
      return updatedSession;
    } catch (e) {
      console.error('Erro ao sincronizar sessão com backend:', e);
      return session;
    }
  },

  // 🔵 LOGIN REAL → chama /login na API
  login: async (email: string, password: string): Promise<AuthResult> => {
    if (!email || !password) {
      return { success: false, message: 'Informe e-mail e senha.' };
    }

    try {
      const res = await fetch(`${API_BASE}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok || !data || !data.ok) {
        return {
          success: false,
          message: data?.message || 'E-mail ou senha incorretos.',
        };
      }

      const rawUser = data.user || data;
      
      const planType =
        rawUser.planType ||
        rawUser.plan_type ||
        data.planType ||
        data.plan_type ||
        'free';

      const planStatus =
        rawUser.planStatus ||
        rawUser.plan_status ||
        data.planStatus ||
        data.plan_status ||
        'inactive';

      const periodEnd =
        rawUser.periodEnd ||
        rawUser.period_end ||
        data.periodEnd ||
        data.period_end ||
        null;

      const freeConsumed = !!(
        rawUser.freeConsumed ||
        rawUser.free_consumed ||
        data.freeConsumed
      );

      const authUser: AuthUser = {
        email: rawUser.email || email,
        name: (rawUser.name as string | undefined) || undefined,
        planType,
        planStatus,
        periodEnd,
        freeConsumed,
      };

      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(authUser));
      return { success: true, user: authUser };
    } catch (e) {
      console.error('Erro em authService.login:', e);
      return { success: false, message: 'Erro de conexão. Tente novamente.' };
    }
  },

  // 🔵 REGISTRO REAL → chama /signup na API
  register: async (newUser: RegisteredUser): Promise<AuthResult> => {
    const { email, passwordHash, name } = newUser;

    if (!email || !passwordHash) {
      return { success: false, message: 'Informe e-mail e senha.' };
    }

    try {
      const res = await fetch(`${API_BASE}/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password: passwordHash,
          name,
        }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok || !data || !data.ok) {
        return {
          success: false,
          message: data?.message || 'Erro ao criar conta.',
        };
      }

      const users = authService.getRegisteredUsers();
      const updatedUsers: RegisteredUser[] = [...users, newUser];
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(updatedUsers));

      const authUser: AuthUser = {
        email,
        name,
        planType: 'free',
        planStatus: 'active',
        periodEnd: null,
        freeConsumed: false,
      };

      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(authUser));

      return { success: true, user: authUser, message: data.message };
    } catch (e) {
      console.error('Erro em authService.register:', e);
      return { success: false, message: 'Erro de conexão. Tente novamente.' };
    }
  },

  // 🔁 ESQUECI MINHA SENHA → chama /forgot-password
  requestPasswordReset: async (
    email: string
  ): Promise<{ success: boolean; message: string }> => {
    if (!email) {
      return { success: false, message: 'Informe o e-mail.' };
    }

    try {
      const res = await fetch(`${API_BASE}/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok || data?.ok === false) {
        return {
          success: false,
          message:
            data?.message ||
            'Não foi possível enviar o e-mail de redefinição.',
        };
      }

      return {
        success: true,
        message:
          data?.message ||
          'Se o e-mail estiver cadastrado, você receberá um link para redefinir sua senha.',
      };
    } catch (e) {
      console.error('Erro em requestPasswordReset:', e);
      return {
        success: false,
        message: 'Erro de conexão. Tente novamente.',
      };
    }
  },

  // 🔁 RESET DE SENHA → chama /reset-password
  resetPassword: async (
    token: string,
    newPassword: string
  ): Promise<{ success: boolean; message: string }> => {
    if (!token || !newPassword) {
      return {
        success: false,
        message: 'Token ou nova senha não informados.',
      };
    }

    try {
      const res = await fetch(`${API_BASE}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password: newPassword }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok || !data || data.ok === false) {
        return {
          success: false,
          message:
            data?.message || 'Não foi possível redefinir a senha.',
        };
      }

      return {
        success: true,
        message: data?.message || 'Senha redefinida com sucesso.',
      };
    } catch (e) {
      console.error('Erro em resetPassword:', e);
      return {
        success: false,
        message: 'Erro de conexão. Tente novamente.',
      };
    }
  },

  // Logout: remove apenas a sessão, mantém os usuários registrados locais
  logout: () => {
    localStorage.removeItem(USER_STORAGE_KEY);
  },

  // Continua existindo só pra compatibilidade (lista local)
  getRegisteredUsers: (): RegisteredUser[] => {
    try {
      const stored = localStorage.getItem(USERS_STORAGE_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch (e) {
      return [];
    }
  },

  // Atualiza usuário (Backend + Local)
  updateUser: async (
    currentEmail: string,
    updates: Partial<RegisteredUser>
  ): Promise<{ success: boolean; user?: AuthUser; message?: string }> => {
    const session = authService.getSession();
    
    // Verifica se há sessão ativa correspondente
    if (!session || session.email !== currentEmail) {
      return { success: false, message: 'Sessão inválida. Faça login novamente.' };
    }

    // 1. Atualiza no Backend (Obrigatório)
    try {
      const payload: any = { email: currentEmail, ...updates };
      // Mapeia passwordHash (local) para password (backend)
      if (updates.passwordHash) payload.password = updates.passwordHash;

      const res = await fetch(`${API_BASE}/update-profile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok || !data || data.ok === false) {
        return { 
          success: false, 
          message: data?.message || 'Erro ao atualizar dados no servidor.' 
        };
      }
    } catch (e) {
      console.error("Erro ao atualizar usuário no backend:", e);
      return { success: false, message: 'Erro de conexão. Não foi possível salvar as alterações.' };
    }

    // 2. Se backend ok, atualiza a sessão local
    const newSession: AuthUser = { ...session };
    let changed = false;

    if (updates.name) {
      newSession.name = updates.name;
      changed = true;
    }
    if (updates.email) {
      newSession.email = updates.email;
      changed = true;
    }

    if (changed) {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(newSession));
    }

    // Atualiza storage legado para manter consistência (opcional)
    try {
      const users = authService.getRegisteredUsers();
      const index = users.findIndex(u => u.email === currentEmail);
      if (index !== -1) {
        users[index] = { ...users[index], ...updates };
        localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
      }
    } catch (e) { }

    return { 
      success: true, 
      user: newSession, 
      message: 'Perfil atualizado com sucesso!' 
    };
  },

  deleteAccount: (email: string) => {
    const users = authService.getRegisteredUsers();
    const newUsers = users.filter(u => u.email !== email);
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(newUsers));
    
    const session = authService.getSession();
    if (session && session.email === email) {
      authService.logout();
    }
  }
};