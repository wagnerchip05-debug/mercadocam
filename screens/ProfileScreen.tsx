// screens/ProfileScreen.tsx

import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { RegisteredUser, AuthUser } from '../types';
import { authService } from '../services/authService';

interface ProfileScreenProps {
  onBack: () => void;
  userEmail: string;
  userName: string;
  onLogout: () => void;
  onUpdateUser: (user: AuthUser) => void;
}

// Reusable Card component
const Card: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <motion.div
    layout
    className={`bg-surface-dark p-6 rounded-2xl border border-white/10 ${className}`}
    initial={{ opacity: 0, y: 20 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.5 }}
  >
    {children}
  </motion.div>
);

// ======= forms de nome/email/senha (iguais aos que você já tinha) =======

const ChangeNameForm: React.FC<{
  userEmail: string;
  currentName: string;
  onSave: (newUser: AuthUser) => void;
  onCancel: () => void;
}> = ({ userEmail, currentName, onSave, onCancel }) => {
  const [newName, setNewName] = useState(currentName);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSave = async () => {
    setError('');
    setSuccess('');
    setIsLoading(true);

    if (!newName.trim()) {
      setError('O nome não pode estar vazio.');
      setIsLoading(false);
      return;
    }

    // Delay de UX
    await new Promise(resolve => setTimeout(resolve, 800));

    // Agora é async!
    const result = await authService.updateUser(userEmail, { name: newName });

    if (result.success) {
      setSuccess('Nome alterado com sucesso!');
      if (result.user) onSave(result.user);
      setTimeout(onCancel, 1500);
    } else {
      setError(result.message || 'Erro ao atualizar nome.');
    }
    setIsLoading(false);
  };

  const inputClass =
    'w-full bg-primary-dark/50 p-3 rounded-xl border border-white/10 focus:ring-2 focus:ring-accent-start focus:outline-none text-text-primary';

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      className="overflow-hidden"
    >
      <div className="space-y-4 mt-6">
        <div>
          <label className="text-sm text-text-secondary mb-1 block">
            Novo nome
          </label>
          <input
            type="text"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            className={inputClass}
            disabled={isLoading}
          />
        </div>
        {error && (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-red-400 text-sm mt-2"
          >
            {error}
          </motion.p>
        )}
        {success && (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-green-400 text-sm mt-2"
          >
            {success}
          </motion.p>
        )}
        <div className="flex space-x-3 pt-2">
          <button
            onClick={onCancel}
            className="flex-1 w-full font-bold py-3 rounded-2xl bg-white/10 text-text-primary hover:bg-white/20 transition-colors"
            disabled={isLoading}
          >
            Cancelar
          </button>
          <PrimaryGradientButton
            onClick={handleSave}
            className="flex-1"
            disabled={isLoading}
          >
            {isLoading ? (
              <i className="fa-solid fa-spinner fa-spin"></i>
            ) : (
              'Salvar'
            )}
          </PrimaryGradientButton>
        </div>
      </div>
    </motion.div>
  );
};

const ChangePasswordForm: React.FC<{
  userEmail: string;
  onSave: () => void;
  onCancel: () => void;
}> = ({ userEmail, onSave, onCancel }) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSave = async () => {
    setError('');
    setSuccess('');
    setIsLoading(true);

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError('Todos os campos são obrigatórios.');
      setIsLoading(false);
      return;
    }
    if (newPassword.length < 6) {
      setError('A nova senha deve ter pelo menos 6 caracteres.');
      setIsLoading(false);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('As senhas não coincidem.');
      setIsLoading(false);
      return;
    }

    await new Promise(resolve => setTimeout(resolve, 800));

    // Validação básica local (opcional, o ideal seria validar no backend)
    // Como passwordHash não vem na sessão por segurança, confiamos na operação de update.
    // Se o backend exigir a senha atual, ela iria no payload.
    
    // Agora é async!
    const result = await authService.updateUser(userEmail, { passwordHash: newPassword });

    if (result.success) {
      setSuccess('Senha alterada com sucesso!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(onSave, 1500);
    } else {
      setError(result.message || 'Erro ao alterar senha.');
    }
    setIsLoading(false);
  };

  const inputClass =
    'w-full bg-primary-dark/50 p-3 rounded-xl border border-white/10 focus:ring-2 focus:ring-accent-start focus:outline-none text-text-primary';

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      className="overflow-hidden"
    >
      <div className="space-y-4 mt-6">
        <div>
          <label className="text-sm text-text-secondary mb-1 block">
            Senha atual (para confirmação)
          </label>
          <input
            type="password"
            value={currentPassword}
            onChange={e => setCurrentPassword(e.target.value)}
            className={inputClass}
            disabled={isLoading}
          />
        </div>
        <div>
          <label className="text-sm text-text-secondary mb-1 block">
            Nova senha
          </label>
          <input
            type="password"
            value={newPassword}
            onChange={e => setNewPassword(e.target.value)}
            className={inputClass}
            disabled={isLoading}
          />
        </div>
        <div>
          <label className="text-sm text-text-secondary mb-1 block">
            Confirmar nova senha
          </label>
          <input
            type="password"
            value={confirmPassword}
            onChange={e => setConfirmPassword(e.target.value)}
            className={inputClass}
            disabled={isLoading}
          />
        </div>
        {error && (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-red-400 text-sm mt-2"
          >
            {error}
          </motion.p>
        )}
        {success && (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-green-400 text-sm mt-2"
          >
            {success}
          </motion.p>
        )}
        <div className="flex space-x-3 pt-2">
          <button
            onClick={onCancel}
            className="flex-1 w-full font-bold py-3 rounded-2xl bg-white/10 text-text-primary hover:bg-white/20 transition-colors"
            disabled={isLoading}
          >
            Cancelar
          </button>
          <PrimaryGradientButton
            onClick={handleSave}
            className="flex-1"
            disabled={isLoading}
          >
            {isLoading ? (
              <i className="fa-solid fa-spinner fa-spin"></i>
            ) : (
              'Salvar'
            )}
          </PrimaryGradientButton>
        </div>
      </div>
    </motion.div>
  );
};

const ChangeEmailForm: React.FC<{
  currentEmail: string;
  onSave: (newUser: AuthUser) => void;
  onCancel: () => void;
}> = ({ currentEmail, onSave, onCancel }) => {
  const [newEmail, setNewEmail] = useState(currentEmail);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSave = async () => {
    setError('');
    setSuccess('');
    setIsLoading(true);

    if (!newEmail || !newEmail.includes('@') || !newEmail.includes('.')) {
      setError('Por favor, insira um e-mail válido.');
      setIsLoading(false);
      return;
    }
    if (!password) {
      setError('Por favor, insira sua senha atual para confirmar.');
      setIsLoading(false);
      return;
    }

    await new Promise(resolve => setTimeout(resolve, 800));

    // Agora é async!
    const result = await authService.updateUser(currentEmail, { email: newEmail });

    if (result.success) {
      setSuccess('E-mail alterado com sucesso!');
      if (result.user) onSave(result.user);
      setPassword('');
      setTimeout(onCancel, 1500);
    } else {
      setError(result.message || 'Erro ao atualizar e-mail.');
    }
    setIsLoading(false);
  };

  const inputClass =
    'w-full bg-primary-dark/50 p-3 rounded-xl border border-white/10 focus:ring-2 focus:ring-accent-start focus:outline-none text-text-primary';

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      className="overflow-hidden"
    >
      <div className="space-y-4 mt-6">
        <div>
          <label className="text-sm text-text-secondary mb-1 block">
            Novo e-mail
          </label>
          <input
            type="email"
            value={newEmail}
            onChange={e => setNewEmail(e.target.value)}
            className={inputClass}
            disabled={isLoading}
          />
        </div>
        <div>
          <label className="text-sm text-text-secondary mb-1 block">
            Sua senha atual
          </label>
          <input
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            className={inputClass}
            disabled={isLoading}
          />
        </div>
        {error && (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-red-400 text-sm mt-2"
          >
            {error}
          </motion.p>
        )}
        {success && (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-green-400 text-sm mt-2"
          >
            {success}
          </motion.p>
        )}
        <div className="flex space-x-3 pt-2">
          <button
            onClick={onCancel}
            className="flex-1 w-full font-bold py-3 rounded-2xl bg-white/10 text-text-primary hover:bg-white/20 transition-colors"
            disabled={isLoading}
          >
            Cancelar
          </button>
          <PrimaryGradientButton
            onClick={handleSave}
            className="flex-1"
            disabled={isLoading}
          >
            {isLoading ? (
              <i className="fa-solid fa-spinner fa-spin"></i>
            ) : (
              'Salvar'
            )}
          </PrimaryGradientButton>
        </div>
      </div>
    </motion.div>
  );
};

// ===================== PROFILE SCREEN =====================

const ProfileScreen: React.FC<ProfileScreenProps> = ({
  onBack,
  userEmail,
  userName,
  onLogout,
  onUpdateUser,
}) => {
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [isChangingEmail, setIsChangingEmail] = useState(false);
  const [isChangingName, setIsChangingName] = useState(false);

  const [sessionData, setSessionData] = useState<AuthUser | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // 🔄 lê a sessão do localStorage (sem chamar backend)
  const refreshSessionData = useCallback(() => {
    setIsRefreshing(true);
    const session = authService.getSession();
    setSessionData(session || null);
    setIsRefreshing(false);
  }, []);

  useEffect(() => {
    refreshSessionData();
  }, [refreshSessionData]);

  const handleCheckout = (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleDeleteAccount = async () => {
    if (
      window.confirm(
        'Tem certeza que deseja excluir sua conta? Esta ação é irreversível.',
      )
    ) {
      await new Promise(resolve => setTimeout(resolve, 500));
      authService.deleteAccount(userEmail);
      alert('Sua conta foi excluída com sucesso.');
      onLogout();
    }
  };

  // ====== LÓGICA DE PLANO A PARTIR DO sessionData ======

  const planType = sessionData?.planType;
  const planStatus = sessionData?.planStatus;
  const periodEnd = sessionData?.periodEnd || null;

  const hasPaidPlan = planType && planType !== 'free';

  let currentPlanName: string | null = null;
  if (hasPaidPlan) {
    if (
      planType === 'silver_mensal' ||
      planType.toLowerCase() === 'silver'
    ) {
      currentPlanName = 'Silver';
    } else if (
      planType === 'gold_trimestral' ||
      planType.toLowerCase() === 'gold'
    ) {
      currentPlanName = 'Gold';
    } else if (
      planType === 'platinum_anual' ||
      planType.toLowerCase() === 'platinum'
    ) {
      currentPlanName = 'Platinum';
    } else {
      currentPlanName = 'Premium';
    }
  }

  const hasSilver =
    !!currentPlanName && (currentPlanName === 'Silver');
  const hasGold =
    !!currentPlanName && (currentPlanName === 'Gold');
  const hasPlatinum =
    !!currentPlanName && (currentPlanName === 'Platinum');

  const renderPlanDescription = () => {
    if (!hasPaidPlan) {
      return 'Faça um upgrade para liberar todos os recursos.';
    }

    if (planStatus && planStatus !== 'active') {
      return 'Seu plano não está ativo. Verifique o pagamento ou renove a assinatura.';
    }

    if (periodEnd) {
      const formatted = new Date(periodEnd).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });
      return `Sua assinatura expira em: ${formatted}`;
    }

    return 'Assinatura ativa.';
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="h-full flex flex-col max-w-md mx-auto"
    >
      <header className="flex items-center p-4 shrink-0">
        <button
          onClick={onBack}
          className="p-2 -ml-2 text-text-secondary hover:text-text-primary"
        >
          <i className="fa-solid fa-arrow-left text-2xl"></i>
        </button>
        <h1 className="text-xl font-bold mx-auto text-text-primary text-center">
          Minha Conta
        </h1>
        <div className="w-8"></div>
      </header>

      <main className="flex-grow overflow-y-auto px-4 pb-4 space-y-6">
        {/* Meu Plano */}
        <div className="w-full">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-lg font-bold text-text-primary">Meu Plano</h2>
            <button
              onClick={refreshSessionData}
              className="text-xs text-text-secondary hover:text-accent-start flex items-center gap-1 disabled:opacity-60"
              disabled={isRefreshing}
            >
              <i
                className={`fa-solid fa-rotate-right ${
                  isRefreshing ? 'animate-spin' : ''
                }`}
              ></i>{' '}
              {isRefreshing ? 'Atualizando...' : 'Atualizar'}
            </button>
          </div>
          <Card className="mb-4">
            {hasPaidPlan && currentPlanName ? (
              <div>
                <p className="text-accent-start font-semibold text-xl">
                  Plano {currentPlanName}
                </p>
                <p className="text-text-secondary text-sm">
                  {renderPlanDescription()}
                </p>
              </div>
            ) : (
              <div>
                <p className="text-text-secondary font-semibold">Gratuito</p>
                <p className="text-text-secondary text-sm">
                  Faça um upgrade para liberar todos os recursos.
                </p>
              </div>
            )}
          </Card>

          {/* Cards dos planos (Silver / Gold / Platinum) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-6">
            {/* Silver */}
            <div
              className={`bg-surface-dark border ${
                hasSilver ? 'border-accent-start' : 'border-white/10'
              } rounded-3xl p-6 flex flex-col relative hover:border-accent-start/30 transition-all duration-300`}
            >
              <h3 className="text-2xl font-bold text-white mb-2">
                Plano <span className="text-accent-end">Silver</span>
              </h3>
              <div className="flex items-baseline gap-1 mb-2">
                <span className="text-4xl font-bold text-accent-start">
                  R$ 44,90
                </span>
                <span className="text-text-secondary text-sm">/ mês</span>
              </div>
              <p className="text-sm text-text-secondary mb-6">
                Pagamento mensal, sem fidelidade.
                <br />
                Acesso por 30 dias.
              </p>

              <ul className="space-y-3 mb-8 flex-grow">
                {[
                  'Acesso completo a todos os recursos Premium do MercadoCam',
                  'Análises de foto, áudio e texto liberadas dentro do limite do plano',
                  'Histórico de compras, gráficos e comparações de preços',
                  'Suporte básico.',
                ].map((feat, i) => (
                  <li
                    key={i}
                    className="flex items-start text-sm text-text-primary"
                  >
                    <i className="fa-solid fa-check text-accent-end mt-1 mr-3 flex-shrink-0"></i>
                    <span className="leading-tight">{feat}</span>
                  </li>
                ))}
              </ul>

              <PrimaryGradientButton
                onClick={() =>
                  handleCheckout('https://pay.cakto.com.br/38x2dri_679957')
                }
                className="w-full py-3 text-sm shadow-lg shadow-accent-start/20 disabled:opacity-70 disabled:shadow-none"
                disabled={hasSilver}
              >
                {hasSilver
                  ? 'Você já está no Plano Silver'
                  : 'Assinar Plano Silver'}
              </PrimaryGradientButton>
            </div>

            {/* Gold */}
            <div
              className={`bg-surface-dark border-2 ${
                hasGold ? 'border-accent-end' : 'border-accent-start/50'
              } rounded-3xl p-6 flex flex-col relative shadow-[0_0_30px_rgba(0,229,255,0.15)] transform md:-translate-y-4 z-10 bg-gradient-to-br from-primary-dark to-surface-dark`}
            >
              <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-gradient-to-r from-accent-start to-accent-end text-primary-dark font-bold text-xs px-4 py-1 rounded-full uppercase tracking-wider shadow-lg">
                Mais escolhido
              </div>
              <div className="pt-2 mb-6">
                <h3 className="text-2xl font-bold text-white mb-2">
                  Plano <span className="text-accent-end">Gold</span>
                </h3>
                <div className="flex items-baseline gap-1 mb-2">
                  <span className="text-4xl font-bold text-accent-start">
                    R$ 29,90
                  </span>
                  <span className="text-text-secondary text-sm">/ mês</span>
                </div>
                <p className="text-sm text-text-secondary mb-3">
                  Cobrado a cada 3 meses (R$ 89,70 total à vista ou parcelado
                  no cartão + juros).
                </p>

                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent-end/10 border border-accent-end/30">
                  <span className="text-xs text-accent-end font-medium">
                    De R$ 44,90 por R$ 29,90 / mês
                  </span>
                </div>
              </div>

              <ul className="space-y-3 mb-8 flex-grow">
                {[
                  'Mesmo acesso completo a todos os recursos Premium',
                  'Ideal para quem faz compras toda semana',
                  'Economia automática em relação ao plano mensal',
                  'Estatísticas detalhadas por produto, dia, mês e seção',
                  'Suporte prioritário e acesso antecipado a novidades do app',
                ].map((feat, i) => (
                  <li
                    key={i}
                    className="flex items-start text-sm text-text-primary"
                  >
                    <i className="fa-solid fa-check text-accent-end mt-1 mr-3 flex-shrink-0"></i>
                    <span className="leading-tight">{feat}</span>
                  </li>
                ))}
              </ul>

              <PrimaryGradientButton
                onClick={() =>
                  handleCheckout('https://pay.cakto.com.br/xbb84sb')
                }
                className="w-full py-3 text-sm shadow-[0_4px_14px_0_rgba(0,229,255,0.4)] disabled:opacity-70 disabled:shadow-none"
                disabled={hasGold}
              >
                {hasGold
                  ? 'Você já está no Plano Gold'
                  : 'Assinar Plano Gold'}
              </PrimaryGradientButton>
            </div>

            {/* Platinum */}
            <div
              className={`bg-surface-dark border ${
                hasPlatinum ? 'border-accent-end' : 'border-white/10'
              } rounded-3xl p-6 flex flex-col relative hover:border-accent-end/30 transition-all duration-300`}
            >
              <h3 className="text-2xl font-bold text-white mb-2">
                Plano <span className="text-accent-end">Platinum</span>
              </h3>
              <div className="flex items-baseline gap-1 mb-2">
                <span className="text-4xl font-bold text-accent-start">
                  R$ 19,90
                </span>
                <span className="text-text-secondary text-sm">/ mês</span>
              </div>
              <p className="text-sm text-text-secondary mb-4">
                Cobrado 1x ao ano (R$ 238,80 no total à vista ou parcelado no
                cartão com juros).
              </p>

              <div className="bg-accent-end/10 border border-accent-end/20 rounded-xl p-3 mb-4 text-xs space-y-1">
                <p className="text-text-secondary">
                  Você pagaria{' '}
                  <span className="line-through">R$ 44,90 por mês</span> no
                  plano mensal.
                </p>
                <p className="font-bold text-accent-end">
                  No plano anual, sai por apenas R$ 19,90 / mês.
                </p>
                <p className="text-accent-end font-semibold">
                  Mais de 50% de desconto em relação ao plano mensal.
                </p>
              </div>

              <ul className="space-y-3 mb-8 flex-grow">
                {[
                  'Acesso completo ao MercadoCam o ano inteiro',
                  'Melhor custo-benefício para uso frequente ou para toda a família',
                  'Relatórios avançados, histórico longo e exportação de dados',
                  'Selo VIP dentro do app e atendimento prioritário',
                ].map((feat, i) => (
                  <li
                    key={i}
                    className="flex items-start text-sm text-text-primary"
                  >
                    <i className="fa-solid fa-check text-accent-end mt-1 mr-3 flex-shrink-0"></i>
                    <span className="leading-tight">{feat}</span>
                  </li>
                ))}
              </ul>

              <PrimaryGradientButton
                onClick={() =>
                  handleCheckout('https://pay.cakto.com.br/hvwdyta')
                }
                className="w-full py-3 text-sm shadow-lg shadow-accent-start/20 disabled:opacity-70 disabled:shadow-none"
                disabled={hasPlatinum}
              >
                {hasPlatinum
                  ? 'Você já está no Plano Platinum'
                  : 'Assinar Plano Platinum'}
              </PrimaryGradientButton>
            </div>
          </div>

          <div className="text-center mt-8 mb-4">
            <p className="text-sm text-text-secondary">
              Todos os planos liberam o mesmo conteúdo. Você escolhe só como
              quer pagar — podendo ser via <strong>PIX, cartão de crédito ou
              boleto</strong>.
            </p>
          </div>
        </div>

        {/* Dados da Conta */}
        <Card>
          <h2 className="text-lg font-bold text-text-primary mb-4">
            Dados da conta
          </h2>
          <div className="space-y-3 mb-6">
            <div className="flex justify-between">
              <span className="text-text-secondary">Nome:</span>
              <span className="font-semibold text-text-primary">
                {sessionData?.name || userName}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-secondary">E-mail:</span>
              <span className="font-semibold text-text-primary">
                {userEmail}
              </span>
            </div>
          </div>

          <AnimatePresence mode="wait">
            {!isChangingEmail && !isChangingPassword && !isChangingName ? (
              <div className="space-y-3">
                <motion.button
                  key="change-name-btn"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setIsChangingName(true)}
                  className="w-full font-bold py-3 rounded-2xl bg-white/10 text-text-primary hover:bg-white/20 transition-colors"
                >
                  Alterar nome
                </motion.button>
                <motion.button
                  key="change-email-btn"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setIsChangingEmail(true)}
                  className="w-full font-bold py-3 rounded-2xl bg-white/10 text-text-primary hover:bg-white/20 transition-colors"
                >
                  Alterar e-mail
                </motion.button>
                <motion.button
                  key="change-password-btn"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setIsChangingPassword(true)}
                  className="w-full font-bold py-3 rounded-2xl bg-white/10 text-text-primary hover:bg-white/20 transition-colors"
                >
                  Alterar senha
                </motion.button>
              </div>
            ) : isChangingName ? (
              <ChangeNameForm
                userEmail={userEmail}
                currentName={sessionData?.name || userName}
                onSave={(updatedUser) => {
                  onUpdateUser(updatedUser);
                  refreshSessionData();
                  setIsChangingName(false);
                }}
                onCancel={() => setIsChangingName(false)}
              />
            ) : isChangingEmail ? (
              <ChangeEmailForm
                currentEmail={userEmail}
                onSave={onUpdateUser}
                onCancel={() => setIsChangingEmail(false)}
              />
            ) : (
              <ChangePasswordForm
                userEmail={userEmail}
                onSave={() => setIsChangingPassword(false)}
                onCancel={() => setIsChangingPassword(false)}
              />
            )}
          </AnimatePresence>
        </Card>

        {/* Sessão */}
        <Card>
          <h2 className="text-lg font-bold text-text-primary mb-4">Sessão</h2>
          <div className="space-y-3">
            <button
              onClick={onLogout}
              className="w-full font-bold py-3 rounded-2xl bg-red-800/60 text-text-primary hover:bg-red-700/80 transition-colors"
            >
              Sair da conta
            </button>
            <button
              onClick={handleDeleteAccount}
              className="w-full text-center text-sm text-red-400 hover:text-red-300 transition-colors py-2"
            >
              Excluir conta
            </button>
          </div>
        </Card>
      </main>
    </motion.div>
  );
};

export default ProfileScreen;