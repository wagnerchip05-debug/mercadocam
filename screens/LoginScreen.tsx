import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence, Variants } from 'framer-motion';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import NeonCart from '../components/NeonCart';
import TrueFocusMercadoCam from '../components/TrueFocusMercadoCam';
import { authService } from '../services/authService';
import { AuthUser } from '../types';

interface LoginScreenProps {
  onLoginSuccess: (user: AuthUser) => void;
  onNavigateToRegister: () => void;
  resetTokenFromApp?: string | null;      // 👈 NOVO
  onClearResetToken?: () => void;         // 👈 NOVO
}

type ViewMode = 'login' | 'forgot' | 'reset';

const LoginScreen: React.FC<LoginScreenProps> = ({
  onLoginSuccess,
  onNavigateToRegister,
  resetTokenFromApp,
  onClearResetToken,
}) => {
  const [mode, setMode] = useState<ViewMode>('login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [message, setMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // 👉 AGORA: usa o token vindo do App (props), não lê mais direto da URL
  useEffect(() => {
    if (resetTokenFromApp) {
      setResetToken(resetTokenFromApp);
      setMode('reset');
      setMessage({
        type: 'success',
        text: 'Crie uma nova senha para sua conta.',
      });
    }
  }, [resetTokenFromApp]);

  const handleLogin = async () => {
    setIsLoading(true);
    setMessage(null);

    await new Promise(resolve => setTimeout(resolve, 800));

    try {
      const result = await authService.login(email, password);

      if (result.success && result.user) {
        onLoginSuccess(result.user);
      } else {
        setMessage({ type: 'error', text: result.message || 'Erro ao fazer login.' });
      }
    } catch (err) {
      console.error("Erro no handleLogin:", err);
      setMessage({ type: 'error', text: 'Erro inesperado ao fazer login.' });
    }

    setIsLoading(false);
  };

  const handleForgotPasswordSubmit = async () => {
    setIsLoading(true);
    setMessage(null);

    await new Promise(resolve => setTimeout(resolve, 500));

    try {
      const result = await authService.requestPasswordReset(resetEmail);

      setMessage({
        type: result.success ? 'success' : 'error',
        text: result.message,
      });

      if (result.success) {
        setResetEmail('');
        setTimeout(() => {
          setMode('login');
          setMessage(null);
        }, 3500);
      }
    } catch (err) {
      console.error('Erro em handleForgotPasswordSubmit:', err);
      setMessage({
        type: 'error',
        text: 'Erro inesperado ao solicitar redefinição.',
      });
    }

    setIsLoading(false);
  };

  const handleResetPasswordSubmit = async () => {
    if (!resetToken) {
      setMessage({
        type: 'error',
        text: 'Link de redefinição inválido ou expirado.',
      });
      return;
    }

    if (!newPassword || newPassword.length < 6) {
      setMessage({
        type: 'error',
        text: 'A nova senha deve ter pelo menos 6 caracteres.',
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setMessage({
        type: 'error',
        text: 'As senhas não conferem.',
      });
      return;
    }

    setIsLoading(true);
    setMessage(null);

    await new Promise(resolve => setTimeout(resolve, 500));

    try {
      const result = await authService.resetPassword(resetToken, newPassword);

      setMessage({
        type: result.success ? 'success' : 'error',
        text: result.message,
      });

      if (result.success) {
        setNewPassword('');
        setConfirmPassword('');
        setResetToken(null);

        // Remove o token da URL
        if (typeof window !== 'undefined') {
          window.history.replaceState(null, '', window.location.pathname);
        }

        // avisa o App que já pode esquecer o token
        if (onClearResetToken) {
          onClearResetToken();
        }

        setTimeout(() => {
          setMode('login');
          setMessage({
            type: 'success',
            text: 'Senha redefinida com sucesso. Faça login com sua nova senha.',
          });
        }, 2000);
      }
    } catch (err) {
      console.error('Erro em handleResetPasswordSubmit:', err);
      setMessage({
        type: 'error',
        text: 'Erro inesperado ao redefinir a senha.',
      });
    }

    setIsLoading(false);
  };

  const inputClass =
    "w-full bg-primary-dark/50 p-3 rounded-xl border border-white/10 focus:ring-2 focus:ring-accent-start focus:outline-none text-text-primary placeholder:text-text-secondary";

  const cardVariants: Variants = {
    hidden: { opacity: 0, y: 50, scale: 0.8 },
    visible: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 200, damping: 25 } },
    exit: { opacity: 0, y: -50, scale: 0.8, transition: { duration: 0.3 } }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="flex flex-col items-center justify-center min-h-full text-center px-4 py-8 bg-primary-dark overflow-y-auto"
    >
      <motion.div
        initial={{ y: -50, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.5, delay: 0.1 }}
      >
        <NeonCart size={140} />
      </motion.div>

      <motion.div
        initial={{ y: -20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.5, delay: 0.2 }}
        className="mt-4 mb-2"
      >
        <TrueFocusMercadoCam />
      </motion.div>

      <motion.p
        initial={{ y: -20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.5, delay: 0.3 }}
        className="text-text-secondary mt-1 mb-6"
      >
        {mode === 'reset'
          ? 'Defina uma nova senha para continuar'
          : 'Acesse sua conta para continuar'}
      </motion.p>

      <AnimatePresence mode="wait">
        {mode === 'login' && (
          <motion.div
            key="login-form"
            variants={cardVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="bg-surface-dark p-6 rounded-3xl w-full max-w-sm shadow-2xl border border-white/10"
          >
            <h2 className="text-xl font-bold text-text-primary mb-6">Entrar</h2>

            {message && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className={`p-3 rounded-xl mb-4 text-sm ${
                  message.type === 'error' ? 'bg-red-900/30 text-red-300' : 'bg-green-900/30 text-green-300'
                }`}
              >
                {message.text}
              </motion.div>
            )}

            <div className="space-y-4">
              <div>
                <label htmlFor="email" className="sr-only">E-mail</label>
                <div className="relative">
                  <i className="fa-solid fa-envelope absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary"></i>
                  <input
                    id="email"
                    type="email"
                    placeholder="Seu e-mail"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    className={`${inputClass} pl-12`}
                    autoComplete="email"
                    disabled={isLoading}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="password" className="sr-only">Senha</label>
                <div className="relative">
                  <i className="fa-solid fa-lock absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary"></i>
                  <input
                    id="password"
                    type="password"
                    placeholder="Sua senha"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    className={`${inputClass} pl-12`}
                    autoComplete="current-password"
                    disabled={isLoading}
                  />
                </div>
              </div>
            </div>

            <button
              onClick={() => {
                setMode('forgot');
                setMessage(null);
                setResetEmail(email || '');
              }}
              className="mt-4 text-sm text-text-secondary hover:text-text-primary transition-colors"
              disabled={isLoading}
            >
              Esqueci minha senha?
            </button>

            <PrimaryGradientButton onClick={handleLogin} className="mt-6" disabled={isLoading}>
              {isLoading ? (
                <i className="fa-solid fa-spinner fa-spin mr-2"></i>
              ) : (
                <i className="fa-solid fa-arrow-right-to-bracket mr-2"></i>
              )}
              Entrar
            </PrimaryGradientButton>

            <button
              onClick={onNavigateToRegister}
              className="mt-4 w-full font-bold py-3 rounded-2xl bg-white/10 text-text-primary hover:bg-white/20 transition-colors"
              disabled={isLoading}
            >
              Criar conta
            </button>
          </motion.div>
        )}

        {mode === 'forgot' && (
          <motion.div
            key="forgot-password-form"
            variants={cardVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="bg-surface-dark p-6 rounded-3xl w-full max-w-sm shadow-2xl border border-white/10"
          >
            <h2 className="text-xl font-bold text-text-primary mb-6">Redefinir Senha</h2>

            {message && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className={`p-3 rounded-xl mb-4 text-sm ${
                  message.type === 'error' ? 'bg-red-900/30 text-red-300' : 'bg-green-900/30 text-green-300'
                }`}
              >
                {message.text}
              </motion.div>
            )}

            <p className="text-text-secondary text-sm mb-4">
              Insira seu e-mail para receber um link de redefinição de senha.
            </p>
            <div>
              <label htmlFor="reset-email" className="sr-only">E-mail para redefinição</label>
              <div className="relative">
                <i className="fa-solid fa-envelope absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary"></i>
                <input
                  id="reset-email"
                  type="email"
                  placeholder="Seu e-mail"
                  value={resetEmail}
                  onChange={e => setResetEmail(e.target.value)}
                  className={`${inputClass} pl-12`}
                  autoComplete="email"
                  disabled={isLoading}
                />
              </div>
            </div>

            <div className="flex space-x-3 mt-6">
              <button
                onClick={() => {
                  setMode('login');
                  setMessage(null);
                }}
                className="flex-1 w-full font-bold py-3 rounded-2xl bg-white/10 text-text-primary hover:bg-white/20 transition-colors"
                disabled={isLoading}
              >
                Cancelar
              </button>
              <PrimaryGradientButton
                onClick={handleForgotPasswordSubmit}
                className="flex-1"
                disabled={isLoading || !resetEmail.includes('@')}
              >
                {isLoading ? (
                  <i className="fa-solid fa-spinner fa-spin mr-2"></i>
                ) : (
                  <i className="fa-solid fa-paper-plane mr-2"></i>
                )}
                Enviar link
              </PrimaryGradientButton>
            </div>
          </motion.div>
        )}

        {mode === 'reset' && (
          <motion.div
            key="reset-password-form"
            variants={cardVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="bg-surface-dark p-6 rounded-3xl w-full max-w-sm shadow-2xl border border-white/10"
          >
            <h2 className="text-xl font-bold text-text-primary mb-6">Criar nova senha</h2>

            {message && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className={`p-3 rounded-xl mb-4 text-sm ${
                  message.type === 'error' ? 'bg-red-900/30 text-red-300' : 'bg-green-900/30 text-green-300'
                }`}
              >
                {message.text}
              </motion.div>
            )}

            <div className="space-y-4">
              <div>
                <label htmlFor="new-password" className="sr-only">Nova senha</label>
                <div className="relative">
                  <i className="fa-solid fa-lock absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary"></i>
                  <input
                    id="new-password"
                    type="password"
                    placeholder="Nova senha"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    className={`${inputClass} pl-12`}
                    autoComplete="new-password"
                    disabled={isLoading}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="confirm-password" className="sr-only">Confirmar senha</label>
                <div className="relative">
                  <i className="fa-solid fa-lock absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary"></i>
                  <input
                    id="confirm-password"
                    type="password"
                    placeholder="Confirmar senha"
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    className={`${inputClass} pl-12`}
                    autoComplete="new-password"
                    disabled={isLoading}
                  />
                </div>
              </div>
            </div>

            <div className="flex space-x-3 mt-6">
              <button
                onClick={() => {
                  setMode('login');
                  setMessage(null);
                  setResetToken(null);
                  setNewPassword('');
                  setConfirmPassword('');
                  if (typeof window !== 'undefined') {
                    window.history.replaceState(null, '', window.location.pathname);
                  }
                  if (onClearResetToken) {
                    onClearResetToken();
                  }
                }}
                className="flex-1 w-full font-bold py-3 rounded-2xl bg-white/10 text-text-primary hover:bg-white/20 transition-colors"
                disabled={isLoading}
              >
                Voltar
              </button>
              <PrimaryGradientButton
                onClick={handleResetPasswordSubmit}
                className="flex-1"
                disabled={isLoading}
              >
                {isLoading ? (
                  <i className="fa-solid fa-spinner fa-spin mr-2"></i>
                ) : (
                  <i className="fa-solid fa-key mr-2"></i>
                )}
                Salvar nova senha
              </PrimaryGradientButton>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default LoginScreen;
