import React, { useState } from 'react';
import { motion, AnimatePresence, Variants } from 'framer-motion';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import NeonCart from '../components/NeonCart';
import TrueFocusMercadoCam from '../components/TrueFocusMercadoCam';
import { RegisteredUser, AuthUser } from '../types';
import { authService } from '../services/authService';

interface RegisterScreenProps {
  onRegisterSuccess: (user: AuthUser) => void;
  onNavigateToLogin: () => void;
}

const RegisterScreen: React.FC<RegisterScreenProps> = ({ onRegisterSuccess, onNavigateToLogin }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleRegister = async () => {
    setIsLoading(true);
    setMessage(null);

    // Basic validation
    if (!name.trim() || !email || !password || !confirmPassword) {
      setMessage({ type: 'error', text: 'Todos os campos são obrigatórios.' });
      setIsLoading(false);
      return;
    }
    if (!email.includes('@') || !email.includes('.')) {
      setMessage({ type: 'error', text: 'Por favor, insira um e-mail válido.' });
      setIsLoading(false);
      return;
    }
    if (password.length < 6) {
      setMessage({ type: 'error', text: 'A senha deve ter pelo menos 6 caracteres.' });
      setIsLoading(false);
      return;
    }
    if (password !== confirmPassword) {
      setMessage({ type: 'error', text: 'As senhas não coincidem.' });
      setIsLoading(false);
      return;
    }

    // Simulate network delay
    await new Promise(resolve => setTimeout(resolve, 1000));

    try {
      const newUser: RegisteredUser = { name: name.trim(), email, passwordHash: password };
      const result = await authService.register(newUser);

      if (result.success && result.user) {
        onRegisterSuccess(result.user);
      } else {
        setMessage({ type: 'error', text: result.message || 'Erro ao registrar.' });
      }
    } catch (err) {
      console.error("Erro no handleRegister:", err);
      setMessage({ type: 'error', text: 'Erro inesperado ao registrar.' });
    }

    setIsLoading(false);
  };

  const inputClass = "w-full bg-primary-dark/50 p-3 rounded-xl border border-white/10 focus:ring-2 focus:ring-accent-start focus:outline-none text-text-primary placeholder:text-text-secondary";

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
        Crie sua conta gratuita
      </motion.p>

      <AnimatePresence mode="wait">
        <motion.div
          key="register-form"
          variants={cardVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="bg-surface-dark p-6 rounded-3xl w-full max-w-sm shadow-2xl border border-white/10"
        >
          <h2 className="text-xl font-bold text-text-primary mb-6">Criar Conta</h2>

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
              <label htmlFor="register-name" className="sr-only">Nome Completo</label>
              <div className="relative">
                <i className="fa-solid fa-user absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary"></i>
                <input
                  id="register-name"
                  type="text"
                  placeholder="Seu Nome Completo"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className={`${inputClass} pl-12`}
                  autoComplete="name"
                  disabled={isLoading}
                />
              </div>
            </div>
            <div>
              <label htmlFor="register-email" className="sr-only">E-mail</label>
              <div className="relative">
                <i className="fa-solid fa-envelope absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary"></i>
                <input
                  id="register-email"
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
              <label htmlFor="register-password" className="sr-only">Senha</label>
              <div className="relative">
                <i className="fa-solid fa-lock absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary"></i>
                <input
                  id="register-password"
                  type="password"
                  placeholder="Sua senha (mín. 6 caracteres)"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className={`${inputClass} pl-12`}
                  autoComplete="new-password"
                  disabled={isLoading}
                />
              </div>
            </div>
            <div>
              <label htmlFor="confirm-password" className="sr-only">Confirmar Senha</label>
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

          <PrimaryGradientButton onClick={handleRegister} className="mt-6" disabled={isLoading}>
            {isLoading ? (
              <i className="fa-solid fa-spinner fa-spin mr-2"></i>
            ) : (
              <i className="fa-solid fa-user-plus mr-2"></i>
            )}
            Registrar
          </PrimaryGradientButton>

          <button
            onClick={onNavigateToLogin}
            className="mt-4 w-full font-bold py-3 rounded-2xl bg-white/10 text-text-primary hover:bg-white/20 transition-colors"
            disabled={isLoading}
          >
            Já tenho uma conta?
          </button>
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
};

export default RegisterScreen;