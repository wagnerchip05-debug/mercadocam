import React, { useState, useCallback, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useShoppingSession } from './hooks/useShoppingSession';
import { Screen, AuthUser } from './types';
import HomeScreen from './screens/HomeScreen';
import HistoryScreen from './screens/HistoryScreen';
import PriceHistoryScreen from './screens/PriceHistoryScreen';
import AnalyticsDashboardScreen from './screens/AnalyticsDashboardScreen';
import HelpScreen from './screens/HelpScreen';
import ProfileScreen from './screens/ProfileScreen';
import LoginScreen from './screens/LoginScreen';
import RegisterScreen from './screens/RegisterScreen';
import { authService } from './services/authService';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';

export default function App() {
  const sessionManager = useShoppingSession();

  const [currentScreen, setCurrentScreen] = useState<Screen>('login');
  const [loggedInUser, setLoggedInUser] = useState<AuthUser | null>(() => {
    return authService.getSession();
  });

  // 1) Decide a tela inicial e trata o ?resetToken=... uma ÚNICA vez
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const token = params.get('resetToken');

      if (token) {
        // veio de link de redefinição → garante logout e vai pra LOGIN
        authService.logout();
        sessionManager.clearAllUserData();
        setLoggedInUser(null);
        setCurrentScreen('login');
        return;
      }
    }

    // fluxo normal (sem token)
    const session = authService.getSession();
    if (session) {
      setLoggedInUser(session);
      setCurrentScreen('home');
    } else {
      setCurrentScreen('login');
    }
  }, []); // 👈 roda só uma vez

  // 2) Sincroniza plano com backend, mas NÃO mexe na tela
  useEffect(() => {
    const syncUser = async () => {
      try {
        const updated = await authService.syncSessionFromBackend();
        if (updated) {
          setLoggedInUser(updated);
        }
      } catch (e) {
        console.error('Erro ao sincronizar sessão:', e);
      }
    };
    syncUser();
  }, []);

  // depois do login
  const handleLoginSuccess = useCallback((user: AuthUser) => {
    setLoggedInUser(user);
    setCurrentScreen('home');
  }, []);

  // depois do cadastro
  const handleRegisterSuccess = useCallback((user: AuthUser) => {
    setLoggedInUser(user);
    setCurrentScreen('home');
  }, []);

  const handleLogout = useCallback(() => {
    authService.logout();
    setLoggedInUser(null);
    sessionManager.clearAllUserData();
    setCurrentScreen('login');
  }, [sessionManager]);

  const handleUpdateUserInState = useCallback((updatedUser: AuthUser) => {
    setLoggedInUser(updatedUser);
  }, []);

  const navigateToHistory = useCallback(() => setCurrentScreen('history'), []);
  const navigateToPriceHistory = useCallback(() => setCurrentScreen('price_history'), []);
  const navigateToAnalyticsDashboard = useCallback(() => setCurrentScreen('analytics_dashboard'), []);
  const navigateToHome = useCallback(() => setCurrentScreen('home'), []);
  const navigateToHelp = useCallback(() => setCurrentScreen('help'), []);
  const navigateToProfile = useCallback(() => setCurrentScreen('profile'), []);
  const navigateToLogin = useCallback(() => setCurrentScreen('login'), []);
  const navigateToRegister = useCallback(() => setCurrentScreen('register'), []);

  const pageVariants = {
    initial: { opacity: 0, y: 20 },
    in: { opacity: 1, y: 0 },
    out: { opacity: 0, y: -20 },
  };

  const pageTransition = {
    type: 'tween' as const,
    ease: 'easeInOut' as const,
    duration: 0.4,
  };

  return (
    <div className="h-full w-full bg-primary-dark font-sans flex flex-col">
      <AnimatePresence mode="wait">
        {currentScreen === 'login' && (
          <motion.div
            key="login"
            initial="initial"
            animate="in"
            exit="out"
            variants={pageVariants}
            transition={pageTransition}
            className="h-full"
          >
            <LoginScreen
              onLoginSuccess={handleLoginSuccess}
              onNavigateToRegister={navigateToRegister}
            />
          </motion.div>
        )}

        {currentScreen === 'register' && (
          <motion.div
            key="register"
            initial="initial"
            animate="in"
            exit="out"
            variants={pageVariants}
            transition={pageTransition}
            className="h-full"
          >
            <RegisterScreen
              onRegisterSuccess={handleRegisterSuccess}
              onNavigateToLogin={navigateToLogin}
            />
          </motion.div>
        )}

        {currentScreen === 'home' && (
          <motion.div
            key="home"
            initial="initial"
            animate="in"
            exit="out"
            variants={pageVariants}
            transition={pageTransition}
            className="h-full"
          >
            <HomeScreen
              sessionManager={sessionManager}
              onNavigateToHistory={navigateToHistory}
              onNavigateToPriceHistory={navigateToPriceHistory}
              onNavigateToAnalyticsDashboard={navigateToAnalyticsDashboard}
              onNavigateToHelp={navigateToHelp}
              onNavigateToProfile={loggedInUser ? navigateToProfile : navigateToLogin}
              userName={loggedInUser?.name || null}
            />
          </motion.div>
        )}

        {currentScreen === 'history' && loggedInUser && (
          <motion.div
            key="history"
            initial="initial"
            animate="in"
            exit="out"
            variants={pageVariants}
            transition={pageTransition}
            className="h-full"
          >
            <HistoryScreen onBack={navigateToHome} />
          </motion.div>
        )}

        {currentScreen === 'price_history' && loggedInUser && (
          <motion.div
            key="price_history"
            initial="initial"
            animate="in"
            exit="out"
            variants={pageVariants}
            transition={pageTransition}
            className="h-full"
          >
            <PriceHistoryScreen onBack={navigateToHome} />
          </motion.div>
        )}

        {currentScreen === 'analytics_dashboard' && loggedInUser && (
          <motion.div
            key="analytics_dashboard"
            initial="initial"
            animate="in"
            exit="out"
            variants={pageVariants}
            transition={pageTransition}
            className="h-full"
          >
            <AnalyticsDashboardScreen onBack={navigateToHome} />
          </motion.div>
        )}

        {currentScreen === 'help' && (
          <motion.div
            key="help"
            initial="initial"
            animate="in"
            exit="out"
            variants={pageVariants}
            transition={pageTransition}
            className="h-full"
          >
            <HelpScreen onBack={navigateToHome} />
          </motion.div>
        )}

        {currentScreen === 'profile' && loggedInUser && (
          <motion.div
            key="profile"
            initial="initial"
            animate="in"
            exit="out"
            variants={pageVariants}
            transition={pageTransition}
            className="h-full"
          >
            <ProfileScreen
              onBack={navigateToHome}
              userEmail={loggedInUser.email}
              userName={loggedInUser.name}
              onLogout={handleLogout}
              onUpdateUser={handleUpdateUserInState}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
