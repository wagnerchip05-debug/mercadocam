import React from 'react';
import { motion } from 'framer-motion';

interface SettingsScreenProps {
  onBack: () => void;
}

const SettingsScreen: React.FC<SettingsScreenProps> = ({ onBack }) => {
  return (
    <div className="h-full flex flex-col max-w-md mx-auto p-4">
      <header className="flex items-center shrink-0">
        <button onClick={onBack} className="p-2 -ml-2 text-text-secondary hover:text-text-primary">
          <i className="fa-solid fa-arrow-left text-2xl"></i>
        </button>
        <h1 className="text-xl font-bold mx-auto text-text-primary text-center">CONFIGURAÇÕES</h1>
        <div className="w-8"></div>
      </header>
      <main className="flex-grow flex items-center justify-center">
        <p className="text-text-secondary">Página de Configurações em construção.</p>
      </main>
    </div>
  );
};

export default SettingsScreen;
