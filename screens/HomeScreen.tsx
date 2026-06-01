import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { motion, animate, AnimatePresence, Variants } from 'framer-motion';
import { useShoppingSession } from '../hooks/useShoppingSession';
import { formatCentsToBRL, parseBrazilianPriceToCents, formatBRLInput } from '../utils/currency';
import { geminiService } from '../services/geminiService';
import { RecognitionMode, SessionItem, QuickReplyCard, ChatMessageData, PendingItem, PriceHistoryItem, PriceStats } from '../types';
import ChatMessage from '../components/ChatMessage';
import { SegmentedControl } from '../components/SegmentedControl';
import FinalPurchaseSummaryScreen from '../components/FinalPurchaseSummaryScreen';
import { ItemDetailsModal, MEAT_KEYWORDS, BAKERY_KEYWORDS } from '../components/ItemDetailsModal';
import NeonCart from '../components/NeonCart';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import ConfirmItemScreen from './ConfirmItemScreen';
import { QuantityStepper } from '../components/QuantityStepper';
import { usePriceHistory } from '../hooks/usePriceHistory';
import { PRODUCE_AVG_WEIGHTS_KG } from '../data/produceData';
// FIX: Replace non-existent 'resolveProductFamily' with 'normalizeProduct' to correctly resolve product information.
import { normalizeProduct } from '../services/categoryService';
import { authService } from '../services/authService';

// mesma URL que você usa no authService
const API_BASE = 'https://mercadocam-api-331743277666.us-west1.run.app';
// --- Start of Image Resizing Logic ---
// ADD: Helper function to resize images on the client side.
// This significantly reduces upload size, which is the main cause of slowness
// when using mobile data, as reported by the user.
const resizeImage = (file: File, maxWidth: number, maxHeight: number, quality: number): Promise<File> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      if (!event.target?.result) {
        return reject(new Error('Failed to read file'));
      }
      img.src = event.target.result as string;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let { width, height } = img;

        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }
        
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          return reject(new Error('Could not get canvas context'));
        }
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              return reject(new Error('Canvas to Blob conversion failed'));
            }
            // Create a new file, ensuring the name has a .jpeg extension for the new mime type.
            const newFile = new File([blob], file.name.replace(/\.[^/.]+$/, ".jpeg"), {
              type: 'image/jpeg',
              lastModified: Date.now(),
            });
            resolve(newFile);
          },
          'image/jpeg',
          quality
        );
      };
      img.onerror = (error) => reject(error);
    };
    reader.onerror = (error) => reject(error);
  });
};
// --- End of Image Resizing Logic ---


// --- Start of Audio Recording Logic ---
const useAudioRecorder = (onRecordingComplete: (blob: Blob) => void) => {
    const [isRecording, setIsRecording] = useState(false);
    const [elapsedTime, setElapsedTime] = useState(0);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const audioChunksRef = useRef<Blob[]>([]);
    const timerIntervalRef = useRef<number | null>(null);
    const isCancelledRef = useRef(false);

    const stopRecording = useCallback(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
            mediaRecorderRef.current.stop(); // This will trigger the 'onstop' event
        }
        if (timerIntervalRef.current) {
            clearInterval(timerIntervalRef.current);
            timerIntervalRef.current = null;
        }
        setIsRecording(false);
    }, []);

    useEffect(() => {
        // Limit recording to 20 seconds to prevent huge files and long processing times
        if (isRecording && elapsedTime >= 20) {
            stopRecording();
        }
    }, [isRecording, elapsedTime, stopRecording]);

    const cancelRecording = useCallback(() => {
        isCancelledRef.current = true;
        stopRecording();
    }, [stopRecording]);

    const startRecording = async () => {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            alert("A API de gravação de áudio não é suportada neste navegador.");
            return;
        }

        try {
            // Force Mono and lower sample rate to drastically reduce data
            const stream = await navigator.mediaDevices.getUserMedia({ 
                audio: {
                    channelCount: 1,
                    sampleRate: 16000, // 16kHz is ideal for speech recognition
                    echoCancellation: true,
                    noiseSuppression: true,
                } 
            });
            
            isCancelledRef.current = false;
            audioChunksRef.current = [];
            
            // Optimized MIME types: prioritize WebM/Opus for efficiency (smaller size -> faster analysis)
            // MP4 is kept as a fallback for iOS Safari.
            const mimeTypes = [
                'audio/webm;codecs=opus',
                'audio/webm',
                'audio/mp4',
                'audio/ogg;codecs=opus',
            ];
            const supportedMimeType = mimeTypes.find(type => MediaRecorder.isTypeSupported(type));

            if (!supportedMimeType) {
                console.error("Audio recording not supported or no compatible mimeType found.");
                alert("A gravação de áudio não é suportada ou nenhum formato compatível foi encontrado neste navegador.");
                return;
            }
            
            // Set audioBitsPerSecond to 24kbps. 
            // Even lower than before to ensure small files even on bad connections.
            const recorder = new MediaRecorder(stream, { 
                mimeType: supportedMimeType,
                audioBitsPerSecond: 24000 
            });
            mediaRecorderRef.current = recorder;

            recorder.ondataavailable = (event) => {
                if (event.data && event.data.size > 0) {
                    audioChunksRef.current.push(event.data);
                }
            };

            recorder.onstop = () => {
                if (!isCancelledRef.current) {
                    const audioBlob = new Blob(audioChunksRef.current, { type: supportedMimeType });
                    onRecordingComplete(audioBlob);
                }
                // Clean up tracks
                stream.getTracks().forEach(track => track.stop());
            };

            recorder.start(1000); // Collect chunks every second
            setIsRecording(true);
            setElapsedTime(0);
            timerIntervalRef.current = window.setInterval(() => {
                setElapsedTime(prev => prev + 1);
            }, 1000);

        } catch (err) {
            console.error("Error accessing microphone:", err);
            alert("Não foi possível acessar o microfone. Por favor, verifique as permissões.");
            setIsRecording(false);
        }
    };

    return { isRecording, elapsedTime, startRecording, stopRecording, cancelRecording };
};

const MicrophoneButton: React.FC<{
  onAudioSend: (blob: Blob) => void;
}> = ({ onAudioSend }) => {
    const [isProcessing, setIsProcessing] = useState(false);

    const handleRecordingComplete = useCallback((blob: Blob) => {
        if (blob.size > 100) { // Basic check to avoid empty recordings
            setIsProcessing(true);
            onAudioSend(blob);
            // Artificial delay removed; managed by parent state usually, 
            // but here we just reset after a short while to allow re-recording if needed
            setTimeout(() => setIsProcessing(false), 2000);
        }
    }, [onAudioSend]);

    const { isRecording, elapsedTime, startRecording, stopRecording, cancelRecording } = useAudioRecorder(handleRecordingComplete);
    
    const formatTime = (seconds: number) => {
        const minutes = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${minutes}:${secs.toString().padStart(2, '0')}`;
    };

    if (isProcessing) {
        return (
            <div className="w-full flex items-center justify-center p-3 text-sm text-text-secondary animate-pulse">
                <i className="fa-solid fa-spinner fa-spin mr-2"></i> Processando áudio...
            </div>
        );
    }
    
    if (isRecording) {
        return (
            <div className="w-full flex items-center justify-between py-2 pl-1 pr-2">
                <button
                    onClick={cancelRecording}
                    className="w-12 h-12 flex-shrink-0 rounded-full text-red-400 flex items-center justify-center text-xl hover:bg-red-900/50 transition-colors"
                    aria-label="Cancelar gravação"
                >
                    <i className="fa-solid fa-trash-can"></i>
                </button>
                <div className="flex-grow flex items-center justify-center px-2 space-x-2 min-w-0">
                    <motion.div 
                        animate={{ scale: [1, 1.1, 1] }}
                        transition={{ duration: 1, repeat: Infinity }}
                        className="w-3 h-3 rounded-full bg-red-500 flex-shrink-0"
                    />
                    <span className="font-mono text-sm text-text-primary tabular-nums">{formatTime(elapsedTime)}</span>
                </div>
                <button
                    onClick={stopRecording}
                    className="w-12 h-12 flex-shrink-0 bg-accent-start rounded-full text-primary-dark flex items-center justify-center text-xl hover:opacity-90 transition-opacity disabled:opacity-50"
                    aria-label="Confirmar gravação"
                >
                    <i className="fa-solid fa-paper-plane"></i>
                </button>
            </div>
        );
    }

    return (
        <button
            onClick={startRecording}
            className="w-12 h-12 flex-shrink-0 bg-primary-dark/50 rounded-full text-accent-start flex items-center justify-center text-xl hover:opacity-90 transition-all active:scale-110"
        >
            <i className="fa-solid fa-microphone"></i>
        </button>
    );
};
// --- End of Audio Recording Logic ---

// --- Start Pre-Shopping List Tracker ---
const PreShoppingListTracker: React.FC<{
  list: string[];
  foundItems: string[];
  onClear: () => void;
}> = ({ list, foundItems, onClear }) => {
  const total = list.length;
  const foundCount = new Set(foundItems).size;
  const progress = total > 0 ? Math.round((foundCount / total) * 100) : 0;
  const remainingItems = list.filter(item => !foundItems.includes(item));
  const [isExpanded, setIsExpanded] = useState(true);

  return (
    <motion.div layout className="bg-surface-dark p-4 rounded-2xl mb-4 text-sm">
      <div className="flex justify-between items-center cursor-pointer" onClick={() => setIsExpanded(!isExpanded)}>
        <div className="flex items-center">
          <i className="fa-solid fa-list-check text-accent-start mr-3"></i>
          <h3 className="font-bold text-text-primary">Lista de Compras</h3>
        </div>
        <div className="flex items-center space-x-3">
            <span className="font-bold text-text-secondary">{foundCount} / {total}</span>
             <motion.i
              className="fa-solid fa-chevron-down text-text-secondary transition-transform"
              animate={{ rotate: isExpanded ? 0 : -90 }}
            />
        </div>
      </div>
      
      <div className="w-full bg-primary-dark/80 rounded-full h-1.5 my-3">
        <motion.div
          className="bg-gradient-to-r from-accent-start to-accent-end rounded-full h-1.5"
          initial={{ width: '0%' }}
          animate={{ width: `${progress}%` }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
        />
      </div>

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <div className="grid grid-cols-2 gap-x-4 mt-2">
                <div>
                    <h4 className="font-semibold text-text-secondary mb-1">Faltando:</h4>
                    {remainingItems.length > 0 ? (
                        <ul className="space-y-1">
                        {remainingItems.map(item => (
                            <li key={item} className="flex items-center">
                                <i className="fa-regular fa-square text-text-secondary/70 mr-2 text-xs"></i>
                                <span className="text-text-primary capitalize">{item}</span>
                            </li>
                        ))}
                        </ul>
                    ) : (
                        <p className="text-text-secondary/70 italic">Tudo certo!</p>
                    )}
                </div>
                 <div>
                    <h4 className="font-semibold text-text-secondary mb-1">Encontrados:</h4>
                    {foundItems.length > 0 && (
                        <ul className="space-y-1">
                        {foundItems.map(item => (
                            <li key={item} className="flex items-center text-text-secondary">
                                <i className="fa-regular fa-check-square text-accent-end mr-2 text-xs"></i>
                                <span className="line-through capitalize">{item}</span>
                            </li>
                        ))}
                        </ul>
                    )}
                </div>
            </div>
             <button onClick={onClear} className="text-xs text-red-400 hover:text-red-300 transition-colors mt-4 w-full text-center">
                <i className="fa-solid fa-trash-can mr-1"></i> Limpar Lista
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
// --- End Pre-Shopping List Tracker ---


interface WelcomeScreenProps {
  onStart: () => void;
  onNavigateToHistory: () => void;
  onNavigateToPriceHistory: () => void;
  onNavigateToAnalyticsDashboard: () => void;
  onNavigateToHelp: () => void;
  onNavigateToProfile: () => void; // This can now navigate to login or profile
  userName: string | null; // Add userName prop
}

const menuContainerVariants: Variants = {
  open: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring', stiffness: 300, damping: 25, staggerChildren: 0.07, delayChildren: 0.1 },
  },
  closed: {
    opacity: 0,
    y: -20,
    transition: { duration: 0.2, when: "afterChildren", staggerChildren: 0.05, staggerDirection: -1 }
  }
};

const menuItemVariants: Variants = {
  open: {
    y: 0,
    opacity: 1,
    transition: {
      y: { stiffness: 1000, velocity: -100 }
    }
  },
  closed: {
    y: 20,
    opacity: 0,
    transition: {
      y: { stiffness: 1000 }
    }
  }
};

const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ 
  onStart, 
  onNavigateToHistory,
  onNavigateToPriceHistory,
  onNavigateToAnalyticsDashboard,
  onNavigateToHelp,
  onNavigateToProfile,
  userName // Destructure userName
}) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [planLabel, setPlanLabel] = useState("Seja Premium");

  useEffect(() => {
    const session = authService.getSession();
    if (session && session.planType && session.planType !== 'free' && session.planStatus === 'active') {
        let name = 'Premium';
        if (session.planType === 'silver_mensal') name = 'Silver';
        if (session.planType === 'gold_trimestral') name = 'Gold';
        if (session.planType === 'platinum_anual') name = 'Platinum';
        setPlanLabel(`Plano atual: ${name}`);
    } else {
        setPlanLabel("Seja Premium");
    }
  }, []);

  // --- SVG Icons for Menu ---
  const DicasIcon = () => (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2a7 7 0 0 0-7 7c0 3.07 1.667 5.583 4 7v3h6v-3c2.333-1.417 4-3.93 4-7a7 7 0 0 0-7-7z" />
          <line x1="12" y1="22" x2="12" y2="23" />
          <line x1="8" y1="20" x2="16" y2="20" />
      </svg>
  );

  const PerfilIcon = () => (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
          <circle cx="12" cy="7" r="4"></circle>
      </svg>
  );

  const MenuItem: React.FC<{ icon: React.ReactNode; title: string; onClick: () => void; }> = ({ icon, title, onClick }) => (
    <motion.li
      variants={menuItemVariants}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      className="flex items-center p-3 rounded-lg cursor-pointer group transition-colors hover:bg-white/10"
    >
      <div className="mr-4 text-primary-dark group-hover:text-accent-start transition-colors">
          {icon}
      </div>
      <p className="font-bold text-primary-dark group-hover:text-accent-start transition-colors">{title}</p>
    </motion.li>
  );

  const cartVariants: Variants = {
    hidden: {
      opacity: 0,
      x: '-100vw',
      rotate: -10,
    },
    visible: {
      opacity: 1,
      x: 0,
      rotate: 0,
      transition: {
        type: "spring",
        stiffness: 60,
        damping: 12,
        delay: 0.2,
      },
    },
  };

  const containerVariants: Variants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        duration: 0.5,
        when: "beforeChildren",
        staggerChildren: 0.2,
      },
    },
  };

  const itemVariants: Variants = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { type: "spring", stiffness: 100 },
    },
  };

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="relative flex flex-col items-center justify-center h-full text-center p-4"
    >
      <div className="absolute top-4 right-4 z-50">
          <motion.button 
              onClick={() => setIsMenuOpen(prev => !prev)}
              className="font-semibold text-text-secondary hover:text-text-primary transition-colors py-2 px-3 rounded-lg"
              whileTap={{ scale: 0.95 }}
          >
              Menu +
          </motion.button>
          <AnimatePresence>
              {isMenuOpen && (
                  <motion.ul
                      variants={menuContainerVariants}
                      initial="closed"
                      animate="open"
                      exit="closed"
                      className="absolute top-full right-0 mt-2 w-64 bg-white rounded-2xl shadow-xl p-2 border border-black/5"
                      onMouseLeave={() => setIsMenuOpen(false)}
                  >
                      <motion.li
                        variants={menuItemVariants}
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => window.open("https://mercadocam.com/#planos-premium", "_blank")}
                        className="mb-2"
                      >
                        <div className="w-full py-2.5 rounded-xl bg-gradient-to-r from-accent-start to-accent-end text-primary-dark font-bold text-center text-xs shadow-lg flex items-center justify-center cursor-pointer">
                            <i className="fa-solid fa-crown mr-2"></i>
                            {planLabel}
                        </div>
                      </motion.li>
                      <MenuItem icon={<DicasIcon />} title="Dicas de Uso" onClick={() => { setIsMenuOpen(false); onNavigateToHelp(); }} />
                      <MenuItem icon={<PerfilIcon />} title="Perfil / Conta" onClick={() => { setIsMenuOpen(false); onNavigateToProfile(); }} />
                  </motion.ul>
              )}
          </AnimatePresence>
      </div>

      <motion.div variants={cartVariants}>
        <NeonCart size={180} />
      </motion.div>
      <motion.h1 variants={itemVariants} className="text-4xl font-bold mt-4 text-text-primary">
        Olá{userName ? ` ${userName}` : ''}! {/* Display personalized greeting */}
      </motion.h1>
      <motion.p variants={itemVariants} className="text-text-secondary mt-1">
        Bem-vindo(a) ao MercadoCam<br />
        Seu controle inteligente de compras!
      </motion.p>

      <motion.div variants={itemVariants} className="mt-12 w-full max-w-xs space-y-4">
        <PrimaryGradientButton onClick={onStart}>
          <i className="fa-solid fa-plus mr-2"></i>
          Iniciar Nova Compra
        </PrimaryGradientButton>

        <button
          onClick={onNavigateToHistory}
          className="w-full font-bold py-4 rounded-2xl bg-surface-dark text-text-primary hover:bg-white/10 transition-colors flex items-center justify-center"
        >
          <i className="fa-solid fa-calendar-days text-xl w-6 text-center mr-3"></i>
          <span>Histórico de Compras</span>
        </button>

        <button
          onClick={onNavigateToPriceHistory}
          className="w-full font-bold py-4 rounded-2xl bg-surface-dark text-text-primary hover:bg-white/10 transition-colors flex items-center justify-center"
        >
           <div className="w-6 h-6 mr-3 flex items-center justify-center">
                <svg
                    viewBox="0 0 24 24"
                    className="w-full h-full"
                    aria-hidden="true"
                    focusable="false"
                >
                    <text
                        x="12"
                        y="17"
                        textAnchor="middle"
                        fill="currentColor"
                        fontSize="14px"
                        fontWeight="bold"
                        fontFamily="system-ui, sans-serif"
                    >
                        $
                    </text>
                    <g
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    >
                        <polyline points="23 4 23 10 17 10"></polyline>
                        <polyline points="1 20 1 14 7 14"></polyline>
                        <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
                    </g>
                </svg>
           </div>
          <span>Histórico de Preços</span>
        </button>

        <button
          onClick={onNavigateToAnalyticsDashboard}
          className="w-full font-bold py-4 rounded-2xl bg-surface-dark text-text-primary hover:bg-white/10 transition-colors flex items-center justify-center"
        >
          <i className="fa-solid fa-chart-line text-xl w-6 text-center mr-3"></i>
          <span>Painel de Gráficos</span>
        </button>

      </motion.div>
    </motion.div>
  );
};


const formatVolume = (ml: number): string => {
    if (ml >= 1000) {
        return `${(ml / 1000).toString().replace('.', ',')} L`;
    }
    return `${ml} ml`;
};

const formatItemSummary = (item: SessionItem) => {
    const price = formatCentsToBRL(item.unitPriceCents);

    if (item.isEstimate && item.estimatedFromUnits && item.pricingMode === 'per_kg') {
        const kgFormatted = item.qty.toFixed(2).replace('.', ',');
        const grams = Math.round((item.qty * 1000) / 5) * 5;
        const gramsFormatted = new Intl.NumberFormat('pt-BR').format(grams);
        return `${item.estimatedFromUnits} un ≈ ${kgFormatted} kg (~${gramsFormatted} g) x ${price}/kg`;
    }

    switch (item.pricingMode) {
      case 'per_kg':
        return `${item.qty.toString().replace('.',',')} kg x ${price}/kg`;
      case 'per_g':
        return `${item.qty} g x ${price}/g`;
      case 'per_100g':
        return `${item.qty} g x ${price}/100g`;
      case 'per_unit':
      default:
        return `${item.qty} un x ${price}`;
    }
};

interface HeaderProps {
    onNavigateToHistory: () => void;
    onNavigateToPriceHistory: () => void;
    onNavigateToAnalyticsDashboard: () => void;
    onBack: () => void;
    userName: string | null; // Add userName to header props
}

const Header: React.FC<HeaderProps> = ({ onNavigateToHistory, onNavigateToPriceHistory, onNavigateToAnalyticsDashboard, onBack, userName }) => {
  const date = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const buttonClass = "p-2 text-text-secondary hover:text-text-primary transition-colors";

  return (
    <header className="flex justify-between items-center px-4 py-3 shrink-0">
      <div className="flex items-center gap-4">
        <button onClick={onBack} className="p-2 -ml-2 text-accent-end hover:opacity-80 transition-opacity" aria-label="Voltar ao menu inicial">
            <i className="fa-solid fa-chevron-left text-2xl"></i>
        </button>
        <div>
            <h1 className="text-xl font-bold text-text-primary">Olá{userName ? ` ${userName}` : ''}!</h1> {/* Use userName here */}
            <p className="text-sm text-text-secondary capitalize">{date}</p>
        </div>
      </div>
      <div className="flex items-center space-x-2">
        <button onClick={onNavigateToPriceHistory} className={buttonClass} aria-label="Histórico de Preços de Itens">
            <svg
                viewBox="0 0 24 24"
                className="w-6 h-6"
                aria-hidden="true"
                focusable="false"
            >
                <text
                    x="12"
                    y="17"
                    textAnchor="middle"
                    fill="currentColor"
                    fontSize="14px"
                    fontWeight="bold"
                    fontFamily="system-ui, sans-serif"
                >
                    $
                </text>
                <g
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                >
                    <polyline points="23 4 23 10 17 10"></polyline>
                    <polyline points="1 20 1 14 7 14"></polyline>
                    <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
                </g>
            </svg>
        </button>
        <button onClick={onNavigateToAnalyticsDashboard} className={buttonClass} aria-label="Painel de Gráficos">
            <i className="fa-solid fa-chart-line text-2xl"></i>
        </button>
        <button onClick={onNavigateToHistory} className={buttonClass} aria-label="Histórico de Compras">
            <i className="fa-solid fa-calendar-days text-2xl"></i>
        </button>
      </div>
    </header>
  );
};

const AnimatedCounter: React.FC<{ value: number }> = ({ value }) => {
  const [rounded, setRounded] = React.useState(value);
  
  React.useEffect(() => {
    const controls = animate(rounded, value, {
      duration: 1.0,
      ease: 'circOut',
      onUpdate(latest) {
        setRounded(latest);
      },
    });
    return () => controls.stop();
  }, [value]);

  return (
    <motion.div
        key={value}
        initial={{ y: -10, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="text-4xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-accent-start to-accent-end"
    >
        {formatCentsToBRL(Math.round(rounded))}
    </motion.div>
    );
};

const QuickReplies: React.FC<{
  cards: QuickReplyCard[];
  onCardClick: (action: string, label: string, data?: any) => void;
}> = ({ cards, onCardClick }) => {
  if (!cards || cards.length === 0) return null;
  return (
    <div className="px-4 pt-3">
        <div className="flex gap-2 overflow-x-auto pb-2">
        {cards.map((card) => (
            <motion.button
                key={card.action + card.label}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                onClick={() => onCardClick(card.action, card.label, card.data)}
                disabled={card.enabled === false}
                className="flex-shrink-0 px-4 py-2 text-sm font-semibold bg-surface-dark text-text-primary rounded-full hover:bg-white/20 disabled:opacity-50 disabled:hover:bg-surface-dark transition-colors"
            >
            {card.label}
            </motion.button>
        ))}
        </div>
    </div>
  );
};

const DeleteConfirmationModal: React.FC<{
  item: SessionItem;
  onConfirm: (itemId: string, quantity?: number) => void;
  onCancel: () => void;
}> = ({ item, onConfirm, onCancel }) => {
    const [quantityToDelete, setQuantityToDelete] = useState(1);

    const handleConfirmAll = () => {
        onConfirm(item.id, item.qty);
    };

    const handleConfirmPartial = () => {
        if (quantityToDelete > 0) {
            onConfirm(item.id, quantityToDelete);
        }
    };

    const isUnitBased = item.pricingMode === 'per_unit' || !item.pricingMode;

    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-primary-dark/80 backdrop-blur-sm z-40 flex items-center justify-center p-4"
        onClick={onCancel}
      >
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.9, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 25 }}
          onClick={(e) => e.stopPropagation()}
          className="bg-surface-dark rounded-3xl p-6 w-full max-w-sm text-center shadow-2xl border border-white/10"
        >
          <h2 className="text-xl font-bold text-text-primary mb-2">Excluir Item?</h2>
          <p className="text-text-secondary mb-6">
            Você está prestes a excluir <span className="font-bold text-text-primary">"{item.name}"</span>.
          </p>

          {isUnitBased && item.qty > 1 && (
            <div className="mb-6 bg-primary-dark/50 p-4 rounded-2xl">
                <p className="text-sm text-text-secondary mb-3">Você tem {item.qty} unidades. Quantas deseja excluir?</p>
                <div className="flex items-center justify-center bg-surface-dark p-1 rounded-2xl border border-white/10">
                    <button onClick={() => setQuantityToDelete(q => Math.max(1, q - 1))} className="w-12 h-12 text-2xl text-accent-start rounded-full hover:bg-white/10 transition-colors" aria-label="Diminuir quantidade">
                        <i className="fa-solid fa-minus"></i>
                    </button>
                    <span className="text-2xl font-bold w-20 text-center text-text-primary tabular-nums">{quantityToDelete}</span>
                    <button onClick={() => setQuantityToDelete(q => Math.min(item.qty, q + 1))} className="w-12 h-12 text-2xl text-accent-start rounded-full hover:bg-white/10 transition-colors" aria-label="Aumentar quantidade">
                         <i className="fa-solid fa-plus"></i>
                    </button>
                </div>
                <button onClick={handleConfirmAll} className="w-full mt-4 py-2 text-sm font-bold text-red-400 hover:bg-red-900/50 transition-colors rounded-xl">
                    Excluir todas as {item.qty} unidades
                </button>
            </div>
          )}

          <div className="flex space-x-3">
             <button onClick={onCancel} className="flex-1 w-full font-bold py-3 rounded-2xl bg-white/10 text-text-primary hover:bg-white/20 transition-colors">
                Cancelar
            </button>
            <button
                onClick={isUnitBased && item.qty > 1 ? handleConfirmPartial : handleConfirmAll}
                className="flex-1 w-full font-bold py-3 rounded-2xl bg-red-800/80 text-text-primary hover:bg-red-700/90 transition-colors"
            >
                {isUnitBased && item.qty > 1 ? `Excluir ${quantityToDelete}` : "Excluir"}
            </button>
          </div>

        </motion.div>
      </motion.div>
    );
};

const EditItemModal: React.FC<{
  item: SessionItem;
  onConfirm: (updates: { name: string; qty: number; unitPriceCents: number; subtotalCents: number; }) => void;
  onCancel: () => void;
}> = ({ item, onConfirm, onCancel }) => {
    const [name, setName] = useState(item.name);
    const [quantity, setQuantity] = useState(item.qty);
    const [price, setPrice] = useState(formatBRLInput(String(item.unitPriceCents)));
    const [priceInCents, setPriceInCents] = useState(item.unitPriceCents);

    const stepperConfig = useMemo(() => {
        let config = { min: 1, step: 1, precision: 0, unit: 'un' };
        switch (item.pricingMode) {
            case 'per_kg':
                config = { min: 0.05, step: 0.05, precision: 3, unit: 'kg' };
                break;
            case 'per_g':
            case 'per_100g':
                config = { min: 10, step: 10, precision: 0, unit: 'g' };
                break;
        }
        return config;
    }, [item.pricingMode]);

    const handlePriceChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const formatted = formatBRLInput(e.target.value);
        setPrice(formatted);
        const cents = parseBrazilianPriceToCents(formatted);
        setPriceInCents(cents);
    };

    const subtotalCents = useMemo(() => {
        if (!quantity || !priceInCents || priceInCents < 0) return 0;
        switch (item.pricingMode) {
            case 'per_kg':
                return Math.round(quantity * priceInCents);
            case 'per_g':
                return Math.round(quantity * priceInCents);
            case 'per_100g':
                return Math.round((quantity / 100) * priceInCents);
            case 'per_unit':
            default:
                return Math.round(quantity * priceInCents);
        }
    }, [quantity, priceInCents, item.pricingMode]);

    const handleConfirm = () => {
        if (name.trim() && priceInCents >= 0 && quantity >= stepperConfig.min) {
            onConfirm({
                name: name.trim(),
                qty: quantity,
                unitPriceCents: priceInCents,
                subtotalCents,
            });
        }
    };
    
    const isFormValid = name.trim() !== '' && priceInCents >= 0 && quantity >= stepperConfig.min;

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-primary-dark/80 backdrop-blur-sm z-40 flex items-center justify-center p-4"
            onClick={onCancel}
        >
            <motion.div
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 300, damping: 25 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-surface-dark rounded-3xl p-6 w-full max-w-sm shadow-2xl border border-white/10"
            >
                <h2 className="text-xl font-bold text-text-primary mb-6 text-center">Editar Item</h2>

                <div className="space-y-4">
                    <div>
                        <label htmlFor="edit-product-name" className="text-sm text-text-secondary mb-1 block">Nome do Produto</label>
                        <input id="edit-product-name" type="text" value={name} onChange={e => setName(e.target.value)} className="w-full bg-primary-dark/50 p-3 rounded-xl border border-white/10 focus:ring-2 focus:ring-accent-start focus:outline-none" />
                    </div>

                    <div>
                        <label className="text-sm text-text-secondary mb-1 block">Quantidade</label>
                        <QuantityStepper value={quantity} onChange={setQuantity} {...stepperConfig} />
                    </div>

                    <div>
                        <label htmlFor="edit-unit-price" className="text-sm text-text-secondary mb-1 block">Preço Unitário</label>
                        <div className="relative">
                            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary">R$</span>
                            <input
                                id="edit-unit-price"
                                type="text"
                                inputMode="decimal"
                                placeholder="0,00"
                                value={price}
                                onChange={handlePriceChange}
                                className="w-full bg-primary-dark/50 p-3 pl-12 rounded-xl border border-white/10 focus:ring-2 focus:ring-accent-start focus:outline-none text-right font-mono text-lg"
                            />
                        </div>
                    </div>
                </div>

                <div className="flex justify-between items-center mb-6 border-t border-primary-dark/80 pt-4 mt-6">
                    <span className="text-text-secondary">Subtotal</span>
                    <span className="text-2xl font-bold text-text-primary">{formatCentsToBRL(subtotalCents)}</span>
                </div>

                <div className="flex space-x-3">
                    <button onClick={onCancel} className="flex-1 w-full font-bold py-3 rounded-2xl bg-white/10 text-text-primary hover:bg-white/20 transition-colors">
                        Cancelar
                    </button>
                    <PrimaryGradientButton onClick={handleConfirm} disabled={!isFormValid} className="flex-1">
                        Salvar Alterações
                    </PrimaryGradientButton>
                </div>

            </motion.div>
        </motion.div>
    );
};

const MissingItemsWarningModal: React.FC<{
  missingItems: string[];
  onContinueShopping: () => void;
  onForceFinish: () => void;
}> = ({ missingItems, onContinueShopping, onForceFinish }) => {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="absolute inset-0 bg-primary-dark/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={onContinueShopping}
    >
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 25 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-surface-dark rounded-3xl p-6 w-full max-w-sm text-center shadow-2xl border border-white/10"
      >
        <div className="mb-4">
            <i className="fa-solid fa-triangle-exclamation text-4xl text-yellow-400 mb-2"></i>
            <h2 className="text-xl font-bold text-text-primary">Itens Faltando!</h2>
        </div>
        
        <p className="text-text-secondary mb-4">
          Você ainda tem <span className="font-bold text-text-primary">{missingItems.length} itens</span> na sua lista que não foram marcados:
        </p>

        <div className="bg-primary-dark/50 rounded-xl p-3 mb-6 max-h-32 overflow-y-auto text-left">
            <ul className="space-y-1">
                {missingItems.map((item, idx) => (
                    <li key={idx} className="text-sm text-text-primary flex items-center">
                        <i className="fa-solid fa-circle-exclamation text-yellow-400 mr-2 text-xs"></i>
                        <span className="capitalize">{item}</span>
                    </li>
                ))}
            </ul>
        </div>

        <p className="text-xs text-text-secondary mb-6">
            Deseja continuar comprando ou encerrar mesmo assim?
        </p>

        <div className="flex flex-col space-y-3">
           <button onClick={onContinueShopping} className="w-full font-bold py-3 rounded-2xl bg-accent-start text-primary-dark hover:bg-accent-start/90 transition-colors">
              Continuar Comprando
          </button>
          <button
              onClick={onForceFinish}
              className="w-full font-bold py-3 rounded-2xl bg-white/5 text-text-secondary hover:bg-white/10 hover:text-text-primary transition-colors text-sm"
          >
              Encerrar Mesmo Assim
          </button>
        </div>

      </motion.div>
    </motion.div>
  );
};

const EndSessionConfirmationModal: React.FC<{
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ onConfirm, onCancel }) => {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-primary-dark/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        onClick={onCancel}
      >
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.9, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 25 }}
          onClick={(e) => e.stopPropagation()}
          className="bg-surface-dark rounded-3xl p-6 w-full max-w-sm text-center shadow-2xl border border-white/10"
        >
          <h2 className="text-xl font-bold text-text-primary mb-2">Encerrar Compra?</h2>
          <p className="text-text-secondary mb-6">
            Você tem certeza que deseja finalizar a sessão de compras atual?
          </p>

          <div className="flex space-x-3">
             <button onClick={onCancel} className="flex-1 w-full font-bold py-3 rounded-2xl bg-white/10 text-text-primary hover:bg-white/20 transition-colors">
                Cancelar
            </button>
            <button
                onClick={onConfirm}
                className="flex-1 w-full font-bold py-3 rounded-2xl bg-red-800/80 text-text-primary hover:bg-red-700/90 transition-colors"
            >
                Confirmar
            </button>
          </div>

        </motion.div>
      </motion.div>
    );
};

const UsageLimitModal: React.FC<{
  mode?: 'audio' | 'image' | 'text' | 'purchase';
  message: string;
  upgradeUrl?: string | null;
  onClose: () => void;
}> = ({ mode = 'purchase', message, upgradeUrl, onClose }) => {
  
  let iconClass = 'fa-lock';

  if (mode === 'audio') {
      iconClass = 'fa-microphone'; 
  } else if (mode === 'image') {
      iconClass = 'fa-camera';
  } else if (mode === 'text') {
      iconClass = 'fa-comment'; 
  } else if (mode === 'purchase') {
      iconClass = 'fa-cart-shopping';
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="absolute inset-0 bg-primary-dark/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 25 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-surface-dark rounded-3xl p-6 w-full max-w-sm text-center shadow-2xl border border-white/10"
      >
        <div className="mb-4">
          <div className="w-16 h-16 rounded-full bg-surface-dark border-2 border-accent-start flex items-center justify-center mx-auto mb-3 relative overflow-hidden">
            <i className={`fa-solid ${iconClass} text-3xl text-accent-start`}></i>
            {/* Added slash overlay for blocked state */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="w-[150%] h-0.5 bg-accent-start -rotate-45"></div>
            </div>
          </div>
          <h2 className="text-xl font-bold text-text-primary">Limite Atingido</h2>
        </div>

        <p className="text-text-secondary mb-6 leading-relaxed">
          {message}
        </p>

        <div className="flex flex-col space-y-3">
          <a
            href={upgradeUrl || "https://mercadocam.com/#planos-premium"}
            target="_blank"
            rel="noopener noreferrer"
            className="block"
          >
            <PrimaryGradientButton>
              Ver Planos e Assinar
            </PrimaryGradientButton>
          </a>
          
          <button
            onClick={onClose}
            className="w-full font-bold py-3 rounded-2xl bg-white/5 text-text-secondary hover:bg-white/10 hover:text-text-primary transition-colors text-sm"
          >
            Fechar
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};

const generateReceiptText = (items: SessionItem[], total: number): string => {
    // New, more compact widths to prevent wrapping on mobile.
    const QTY_WIDTH = 6;
    const PROD_WIDTH = 15;
    const UNIT_WIDTH = 10;
    const SUB_WIDTH = 10;
    const TOTAL_WIDTH = QTY_WIDTH + PROD_WIDTH + UNIT_WIDTH + SUB_WIDTH; // 41 chars
    const DIVIDER = '─'.repeat(TOTAL_WIDTH);

    const centerAlign = (text: string, width: number): string => {
        const padding = width - text.length;
        if (padding <= 0) {
            return text.substring(0, width);
        }
        const leftPadding = Math.floor(padding / 2);
        const rightPadding = padding - leftPadding;
        return ' '.repeat(leftPadding) + text + ' '.repeat(rightPadding);
    };

    let output = `LISTA DE COMPRAS ATÉ AQUI 🧾\n${DIVIDER}\n`;
    
    // Header with shortened labels for smaller columns
    const header = 
        'QTD'.padEnd(QTY_WIDTH) + 
        'PRODUTO'.padEnd(PROD_WIDTH) + 
        centerAlign('UNIT', UNIT_WIDTH) + 
        centerAlign('SUBTOTAL', SUB_WIDTH);
    output += header + '\n';
    
    if (items.length > 0) {
      items.forEach(item => {
          let qtyDisplay: string;
          if (item.pricingMode === 'per_kg') {
              qtyDisplay = `${item.qty.toFixed(2)}kg`; // Reduced precision to save space
          } else if (item.pricingMode === 'per_g' || item.pricingMode === 'per_100g') {
              qtyDisplay = `${item.qty}g`;
          } else { // per_unit or undefined
              qtyDisplay = `${item.qty}x`;
          }
          if (qtyDisplay.length > QTY_WIDTH) {
              qtyDisplay = qtyDisplay.substring(0, QTY_WIDTH);
          }
          const qtyStr = qtyDisplay.padEnd(QTY_WIDTH);
          
          let nameStr = item.name;
          if (nameStr.length > PROD_WIDTH) {
              nameStr = nameStr.substring(0, PROD_WIDTH - 1) + '…';
          }
          nameStr = nameStr.padEnd(PROD_WIDTH);

          const unitPriceStr = centerAlign(formatCentsToBRL(item.unitPriceCents), UNIT_WIDTH);
          const subtotalStr = centerAlign(formatCentsToBRL(item.subtotalCents), SUB_WIDTH);
          
          output += qtyStr + nameStr + unitPriceStr + subtotalStr + '\n';
      });
    } else {
        output += 'Nenhum item adicionado ainda.\n';
    }

    output += `${DIVIDER}\n`;
    const totalStr = formatCentsToBRL(total);
    const totalLabel = 'TOTAL ATÉ AGORA:';
    const labelWidth = QTY_WIDTH + PROD_WIDTH + UNIT_WIDTH;
    const totalLine = totalLabel.padEnd(labelWidth) + centerAlign(totalStr, SUB_WIDTH);
    output += totalLine;
    
    return output;
};


interface HomeScreenProps {
  sessionManager: ReturnType<typeof useShoppingSession>;
  onNavigateToHistory: () => void;
  onNavigateToPriceHistory: () => void;
  onNavigateToAnalyticsDashboard: () => void;
  onNavigateToHelp: () => void;
  onNavigateToProfile: () => void; // This can now navigate to login or profile
  userName: string | null; // Add userName prop
}

const HomeScreen: React.FC<HomeScreenProps> = ({ sessionManager, onNavigateToHistory, onNavigateToPriceHistory, onNavigateToAnalyticsDashboard, onNavigateToHelp, onNavigateToProfile, userName }) => {
  const { 
    activeSession, activeSessionItems, startSession, addItemToSession, 
    removeItemFromSession, updateItemQuantity, updateItem, cancelSession,
    preShoppingList, foundPreShoppingItems, createNewPreShoppingList, 
    markItemsInPreShoppingListAsFound, clearPreShoppingList,
    sessionLimitError,
    clearSessionLimitError,
    submitPurchase,
    closeSession, // 👈 Nova função importada
  } = sessionManager;
  const priceHistory = usePriceHistory();
  const [messages, setMessages] = useState<ChatMessageData[]>([]);
  const [userInput, setUserInput] = useState('');
  const [isAiThinking, setIsAiThinking] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatFileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState<RecognitionMode>(RecognitionMode.TAG);
  const [isChatOpen, setIsChatOpen] = useState(false);
  
  const [confirmingImage, setConfirmingImage] = useState<File | null>(null);
  const [deletingItem, setDeletingItem] = useState<SessionItem | null>(null);
  const [editingItem, setEditingItem] = useState<SessionItem | null>(null);
  const [showEndSessionConfirm, setShowEndSessionConfirm] = useState(false);
  const [showMissingItemsWarning, setShowMissingItemsWarning] = useState(false); // New state for warning
  const [showFinalSummary, setShowFinalSummary] = useState(false);
  const [quickReplies, setQuickReplies] = useState<QuickReplyCard[]>([]);
  // State for conversational item adding
  const [itemAwaitingPrice, setItemAwaitingPrice] = useState<{name: string} | null>(null);
  const [itemAwaitingQuantity, setItemAwaitingQuantity] = useState<PendingItem | null>(null);

  const [lockedModes, setLockedModes] = useState({
    text: false,
    image: false,
    audio: false,
    all: false,
  });

  // Check image limit on mount
  useEffect(() => {
    const checkImageLimit = async () => {
      try {
        const limitCheck = await geminiService.checkLimit('image');
        if (limitCheck && !limitCheck.allowed) {
          setLockedModes(prev => ({ ...prev, image: true }));
        }
      } catch (e) {
        console.error("Failed initial image limit check", e);
      }
    };
    checkImageLimit();
  }, []);

  // State to control specific feature limits modal (audio/text/image)
  const [featureLimitModal, setFeatureLimitModal] = useState<{
    mode: 'audio' | 'image' | 'text' | 'purchase';
    message: string;
    upgradeUrl?: string;
  } | null>(null);

  const [qtyPromptMessageId, setQtyPromptMessageId] = useState<string | number | null>(null);
  
  const total = useMemo(() => 
    activeSessionItems.reduce((sum, item) => sum + item.subtotalCents, 0),
    [activeSessionItems]
  );

  const missingListItems = useMemo(() => 
    preShoppingList.filter(item => !foundPreShoppingItems.includes(item)),
    [preShoppingList, foundPreShoppingItems]
  );

  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = 'auto'; // Reset height to allow shrinking
      textarea.style.height = `${textarea.scrollHeight}px`; // Set to content height
    }
  }, [userInput]);

  const handleAttemptEndSession = useCallback(() => {
    if (missingListItems.length > 0) {
        setShowMissingItemsWarning(true);
        return;
    }

    if (total > 0) {
      setShowEndSessionConfirm(true);
    } else {
      cancelSession();
    }
  }, [total, cancelSession, missingListItems]);

  const handleForceEndSession = useCallback(() => {
      setShowMissingItemsWarning(false);
      setShowEndSessionConfirm(true);
  }, []);
  
  const scrollToBottom = () => {
    // Add a small delay to ensure the DOM is updated before scrolling
    setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 100);
  };

  useEffect(scrollToBottom, [messages, quickReplies]);
  
  const initialQuickReplies: QuickReplyCard[] = useMemo(() => [
    { label: '📸 Etiqueta de Preço', action: 'photo_label' },
    { label: '🧾 Lista de Compras', action: 'show_list' },
    { label: '🗑️ Excluir Último Item', action: 'delete_item', enabled: activeSessionItems.length > 0 },
    { label: '✅ Finalizar Compra', action: 'finalize', enabled: activeSessionItems.length > 0 },
  ], [activeSessionItems.length]);

  const addAiMessage = useCallback((text: string, card?: any, receiptText?: string, associatedItemId?: string) => {
    const aiMessage: ChatMessageData = {
      id: Date.now(),
      sender: 'ai',
      text,
      timestamp: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      itemListCard: card,
      receiptText,
      associatedItemId,
    };
    setMessages(prev => [...prev, aiMessage]);
    return aiMessage;
  }, []);

  const getConfirmationTextWithTotal = (baseText: string, newTotal: number): string => {
      return `${baseText}\n\n✅TOTAL ATUAL = ${formatCentsToBRL(newTotal)}\n\nDeseja adicionar mais itens?`;
  };

  const handleQuantityChangeFromChat = useCallback((itemId: string, delta: number) => {
    const currentItem = activeSessionItems.find(i => i.id === itemId);
    if (!currentItem) return;

    const newItemQty = currentItem.qty + delta;
    const newTotal = total + (delta * currentItem.unitPriceCents);

    let baseConfirmationText = '';
    let newAddedItemId: string | undefined = itemId;

    if (newItemQty > 0) {
        const newSubtotal = currentItem.unitPriceCents * newItemQty;
        const deltaText = delta > 0 ? `+${delta}` : delta;
        baseConfirmationText = `Anotado! ${deltaText} un de ${currentItem.name}. Total de ${newItemQty} un. Subtotal ${formatCentsToBRL(newSubtotal)}.`;
    } else {
        baseConfirmationText = `Item "${currentItem.name}" removido.`;
        newAddedItemId = undefined; // Don't show stepper for a removed item
    }

    updateItemQuantity(itemId, delta);
    const fullConfirmationText = getConfirmationTextWithTotal(baseConfirmationText, newTotal);
    addAiMessage(fullConfirmationText, undefined, undefined, newAddedItemId);

  }, [activeSessionItems, updateItemQuantity, addAiMessage, total]);

  const handleEstimatedQuantityChangeFromChat = useCallback((itemId: string, delta: number) => {
    const item = activeSessionItems.find(i => i.id === itemId);
    if (!item || !item.isEstimate || !item.estimatedFromUnits) return;

    const newUnitCount = item.estimatedFromUnits + delta;
    let newAddedItemId: string | undefined = itemId;

    if (newUnitCount <= 0) {
        const priceReduction = item.subtotalCents;
        const newTotal = total - priceReduction;
        const confirmationText = getConfirmationTextWithTotal(`Item "${item.name}" removido.`, newTotal);
        removeItemFromSession(item.id);
        addAiMessage(confirmationText);
        return;
    }
    
    // FIX: Replaced non-existent 'resolveProductFamily' with 'normalizeProduct' to get the familyId.
    const normalized = normalizeProduct(item.name, 'chat');
    const familyId = normalized.type === 'resolved' ? normalized.key : item.familyId;
    
    const weightPerUnit = (familyId in PRODUCE_AVG_WEIGHTS_KG) 
        ? PRODUCE_AVG_WEIGHTS_KG[familyId as keyof typeof PRODUCE_AVG_WEIGHTS_KG]
        : (item.qty / item.estimatedFromUnits);

    const newQty = newUnitCount * weightPerUnit;
    const newSubtotalCents = Math.round(newQty * item.unitPriceCents);

    updateItem(item.id, {
        qty: parseFloat(newQty.toFixed(3)),
        subtotalCents: newSubtotalCents,
        estimatedFromUnits: newUnitCount,
    });
    
    const newTotal = total - item.subtotalCents + newSubtotalCents;
    const deltaText = delta > 0 ? `+${delta}` : delta;
    const baseConfirmationText = `Anotado! ${deltaText} un de ${item.name}. Total de ${newUnitCount} un (≈ ${newQty.toFixed(2).replace('.',',')} kg). Subtotal ${formatCentsToBRL(newSubtotalCents)}.`;
    const fullConfirmationText = getConfirmationTextWithTotal(baseConfirmationText, newTotal);
    
    addAiMessage(fullConfirmationText, undefined, undefined, newAddedItemId);

  }, [activeSessionItems, total, updateItem, removeItemFromSession, addAiMessage]);
  
  const constructComparisonMessage = useCallback((
    currentItem: PendingItem,
    priceStats: PriceStats | null
  ): string => {
    const currentPriceCents = Math.round(currentItem.unitPriceBRL * 100);
    const currentPriceFormatted = formatCentsToBRL(currentPriceCents);

    if (!priceStats || priceStats.historyCount < 2) {
      return `Anotado! ${currentItem.name} por ${currentPriceFormatted}.\nContinue adicionando itens para eu criar um histórico e te ajudar a economizar!\n\nDeseja adicionar quantas unidades?`;
    }

    const { averagePriceCents, minPriceCents, maxPriceCents, lastPrice } = priceStats;
    const lastPurchaseDate = lastPrice ? new Date(lastPrice.dateTime).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '';

    const isGoodDeal = currentPriceCents <= minPriceCents!;
    const isBelowAverage = currentPriceCents < averagePriceCents!;
    const isExpensive = currentPriceCents >= maxPriceCents!;

    let comparisonText = '';
    const avgPriceFormatted = formatCentsToBRL(averagePriceCents!);

    if (isGoodDeal && priceStats.historyCount > 1) {
        comparisonText = `Ótima notícia! 🎉 Este é o menor preço que já registrei. A média é ${avgPriceFormatted}.`;
    } else if (isExpensive) {
        comparisonText = `Atenção! 😮 O preço hoje está mais alto que o normal. A média costuma ser ${avgPriceFormatted}.`;
    } else if (isBelowAverage) {
        const savings = formatCentsToBRL(averagePriceCents! - currentPriceCents);
        comparisonText = `Bom preço! 👍 Está ${savings} mais barato que a média de ${avgPriceFormatted}.`;
    } else {
        const difference = formatCentsToBRL(currentPriceCents - averagePriceCents!);
        comparisonText = `O preço está um pouco acima da média (${avgPriceFormatted}), cerca de ${difference} mais caro.`;
    }
    
    const lastPurchaseInfo = lastPurchaseDate ? `Sua última compra foi em ${lastPurchaseDate}.\n` : '';

    return `${lastPurchaseInfo}${comparisonText}\n\nDeseja adicionar quantas unidades?`;
  }, []);

  const processAiResponse = useCallback((jsonResponse: any, messageIdToUpdate?: string | number) => {
    if (jsonResponse.error) {
      const errorMessage = { text: `Erro: ${jsonResponse.error}` };
      if (messageIdToUpdate) {
        setMessages(prev =>
          prev.map(m => m.id === messageIdToUpdate ? { ...m, ...errorMessage } : m)
        );
      } else {
        addAiMessage(errorMessage.text);
      }
      return;
    }

    // =========================================
    // ⚠️ LIMITE ATINGIDO (texto / imagem / áudio / compra)
    // =========================================
    if (jsonResponse?.action === "limit_reached") {
      const mode = jsonResponse.mode as "text" | "image" | "audio" | "purchase" | "all" | undefined;

      // atualiza travas
      setLockedModes(prev => {
        const next = { ...prev };

        if (mode === "audio") next.audio = true;
        if (mode === "image") next.image = true;
        if (mode === "text")  next.text  = true;

        // limite de compras ou "all" → trava tudo
        if (mode === "purchase" || mode === "all" || jsonResponse.all === true) {
          next.all   = true;
          next.text  = true;
          next.audio = true;
          next.image = true;
        }

        return next;
      });

      const msg =
        jsonResponse.message ??
        [
          "Você chegou ao limite gratuito no MercadoCam.",
          "Para continuar usando sem travar, assine um dos planos:",
          "https://mercadocam.com/#planos-premium",
        ].join("\n");

      // ADDED: Create the upgrade card data to be displayed in the chat message
      let cardIcon = 'fa-lock';
      let cardDescription = "Tenha acesso ilimitado a áudios, fotos e histórico completo.";

      if (mode === 'audio') {
          cardIcon = 'fa-microphone'; // Base icon, slash handled by UpgradeCard
          cardDescription = "Tenha acesso a mais opção de gravador de voz nos planos premium.";
      } else if (mode === 'image') {
          cardIcon = 'fa-camera';
          cardDescription = "Tenha acesso a mais opção de Tirar fotos da etiqueta ou carrinho nos planos premium";
      }

      const upgradeCardData = {
          title: "Desbloqueie o Premium",
          description: cardDescription,
          url: "https://mercadocam.com/#planos-premium",
          actionLabel: "Ver Planos Premium",
          icon: cardIcon
      };

      if (messageIdToUpdate) {
        // troca a bolinha de “Pensando…” pela mensagem de limite COM o card
        setMessages(prev =>
          prev.map(m =>
            m.id === messageIdToUpdate ? { ...m, text: msg, upgradeCard: upgradeCardData } : m
          )
        );
      } else {
        const newMessage = addAiMessage(msg);
        // We need to update this new message to include the card immediately
        setMessages(prev => 
            prev.map(m => m.id === newMessage.id ? { ...m, upgradeCard: upgradeCardData } : m)
        );
      }

      // SHOW MODAL IMMEDIATELY
      // Especially for 'audio', show the modal with the blocked microphone icon
      setFeatureLimitModal({
        mode: (mode === 'text' || mode === 'image' || mode === 'audio' || mode === 'purchase') ? mode : 'purchase',
        message: msg,
        upgradeUrl: "https://mercadocam.com/#planos-premium"
      });

      return;
    }
    // =========================================
    // FIM BLOCO LIMITE ATINGIDO
    // =========================================

    let newlyAddedItemId: string | undefined = undefined;
    let customMessage: string | null = null;

    if (jsonResponse.pendingItem) {
        // Set pending item first to ensure context is available
        setItemAwaitingPrice(jsonResponse.pendingItem);
        setItemAwaitingQuantity(null);

        const normalized = normalizeProduct(jsonResponse.pendingItem.name, 'chat');
        if (normalized.type === 'ambiguous') {
            addAiMessage(normalized.details.message);
            const ambiguityReplies: QuickReplyCard[] = Object.entries(normalized.details.options).map(([label, productKey]) => ({
                label: label,
                action: 'resolve_ambiguity',
                data: productKey,
            }));
            setQuickReplies(ambiguityReplies);
            if (messageIdToUpdate) {
                setMessages(prev => prev.filter(m => m.id !== messageIdToUpdate));
            }
            return;
        }
    }

    const pendingQtyItemRaw = jsonResponse.items?.find((item: any) => item.qty === null);
    if (pendingQtyItemRaw) {
        // FIX: Derive familyId and familyDisplayName for the pending item to match the PendingItem type.
        const normalized = normalizeProduct(pendingQtyItemRaw.name, 'chat');
        let familyId = pendingQtyItemRaw.name.toLowerCase().replace(/\s/g, '_');
        let familyDisplayName = pendingQtyItemRaw.name;
        if (normalized.type === 'resolved') {
            familyId = normalized.key;
            familyDisplayName = normalized.details.displayName;
        }

        const pendingQtyItem: PendingItem = {
            ...pendingQtyItemRaw,
            pricingMode: pendingQtyItemRaw.pricingMode || 'per_unit',
            familyId,
            familyDisplayName,
        };
        
        const normalizedName = pendingQtyItem.name.toLowerCase();
        
        const isMeatOrBakery = MEAT_KEYWORDS.some(k => normalizedName.includes(k)) || BAKERY_KEYWORDS.some(k => normalizedName.includes(k));
        const isProduceByWeight = (familyId in PRODUCE_AVG_WEIGHTS_KG) && pendingQtyItem.pricingMode === 'per_kg';

        if (isMeatOrBakery || isProduceByWeight) {
            setItemAwaitingQuantity(pendingQtyItem);
            setItemAwaitingPrice(null);
            
            if (messageIdToUpdate) {
                setMessages(prev => prev.filter(m => m.id !== messageIdToUpdate));
            }
            
            setQuickReplies(initialQuickReplies);
            return;
        }

        const priceStats = priceHistory.getProductPriceStats(familyId);
        customMessage = constructComparisonMessage(pendingQtyItem, priceStats);
        setItemAwaitingQuantity(pendingQtyItem);
        setItemAwaitingPrice(null);
    }
    
    if (jsonResponse.action) {
        switch (jsonResponse.action) {
            case 'end_session':
                handleAttemptEndSession();
                break;
            case 'set_pre_shopping_list':
                createNewPreShoppingList(jsonResponse.items || []);
                break;
            case 'mark_items_as_found':
                markItemsInPreShoppingListAsFound(jsonResponse.items || []);
                break;
            case 'clear_pre_shopping_list':
                clearPreShoppingList();
                break;
            case 'delete':
                 if (jsonResponse.item_id && jsonResponse.qty_to_remove) {
                    const { item_id, qty_to_remove, message } = jsonResponse;
                    const item = activeSessionItems.find(i => i.id === item_id);
                    if (item) {
                        const remainingQty = item.qty - qty_to_remove;
                        let baseMessage = message;

                        if (remainingQty > 0) {
                            baseMessage += ` Restam ${remainingQty} unidades.`;
                        }
                        
                        const priceReduction = item.unitPriceCents * qty_to_remove;
                        const newTotal = total - priceReduction;
                        const finalMessage = getConfirmationTextWithTotal(baseMessage, newTotal);
                        
                        removeItemFromSession(item_id, qty_to_remove);
                        
                        if (messageIdToUpdate) {
                            setMessages(prev => prev.map(m => m.id === messageIdToUpdate ? { ...m, text: finalMessage } : m));
                        } else {
                            addAiMessage(finalMessage);
                        }
                        setQuickReplies(initialQuickReplies);
                        return;
                    }
                }
                break;
            case 'update':
                if (jsonResponse.item_id && jsonResponse.updates) {
                    const { item_id, updates } = jsonResponse;
                    const itemToUpdate = activeSessionItems.find(i => i.id === item_id);
                    
                    if (itemToUpdate) {
                        const updatesForSession: Partial<Omit<SessionItem, 'id' | 'sessionId'>> = {};

                        if (updates.name) {
                            updatesForSession.name = updates.name;
                        }
                        if (updates.unitPriceBRL) {
                            const newPriceCents = Math.round(updates.unitPriceBRL * 100);
                            updatesForSession.unitPriceCents = newPriceCents;
                            
                            let newSubtotalCents = 0;
                            switch (itemToUpdate.pricingMode) {
                                case 'per_kg':
                                case 'per_g':
                                case 'per_unit':
                                default:
                                    newSubtotalCents = newPriceCents * itemToUpdate.qty;
                                    break;
                                case 'per_100g':
                                    newSubtotalCents = (itemToUpdate.qty / 100) * newPriceCents;
                                    break;
                            }
                            updatesForSession.subtotalCents = Math.round(newSubtotalCents);
                        }
                        
                        if (Object.keys(updatesForSession).length > 0) {
                            updateItem(item_id, updatesForSession);
                        }
                    }
                }
                break;
        }
    }
    
    if (jsonResponse.parsed) {
        const itemsToParse = Array.isArray(jsonResponse.parsed) ? jsonResponse.parsed : [jsonResponse.parsed];
        let lastAddedItemId: string | undefined = undefined;

        for (const item of itemsToParse) {
            if (item.qty > 0) {
                const { name, qty, unitPriceBRL, subtotalBRL, pricingMode, volume_ml } = item;
                // FIX: Add missing familyId and familyDisplayName to the object passed to addItemToSession.
                const normalized = normalizeProduct(name, 'chat');
                let familyId = name.toLowerCase().replace(/\s/g, '_');
                let familyDisplayName = name;
                if (normalized.type === 'resolved') {
                    familyId = normalized.key;
                    familyDisplayName = normalized.details.displayName;
                }
                const newItem = addItemToSession({
                    name,
                    qty,
                    unitPriceCents: Math.round(unitPriceBRL * 100),
                    subtotalCents: Math.round(subtotalBRL * 100),
                    pricingMode: pricingMode || 'per_unit',
                    familyId,
                    familyDisplayName,
                    volume_ml,
                });
                if (newItem) {
                  lastAddedItemId = newItem.id;
                  priceHistory.addPriceRecord(newItem);
                }
            }
        }
        newlyAddedItemId = lastAddedItemId;
    }

    if (jsonResponse.cards) {
        setQuickReplies(jsonResponse.cards);
    } else {
        setQuickReplies(initialQuickReplies);
    }

    const messageContent = {
        text: customMessage ?? jsonResponse.message ?? '',
        itemListCard: jsonResponse.itemListCard,
        receiptText: jsonResponse.receiptText,
        associatedItemId: newlyAddedItemId,
    };

    let newMessageId: string | number | null = null;
    if (messageIdToUpdate) {
        setMessages(prev => prev.map(m => m.id === messageIdToUpdate ? { ...m, ...messageContent } : m));
        newMessageId = messageIdToUpdate;
    } else if (messageContent.text || messageContent.receiptText) {
        const newMessage = addAiMessage(messageContent.text, messageContent.itemListCard, messageContent.receiptText, messageContent.associatedItemId);
        newMessageId = newMessage.id;
    }
    
    if (pendingQtyItemRaw && newMessageId) {
        setQtyPromptMessageId(newMessageId);
    }

  }, [addItemToSession, activeSessionItems, removeItemFromSession, updateItem, addAiMessage, initialQuickReplies, priceHistory, constructComparisonMessage, handleAttemptEndSession, total, createNewPreShoppingList, markItemsInPreShoppingListAsFound, clearPreShoppingList]);

  const handlePendingItemConfirm = useCallback((itemData: Omit<SessionItem, 'id' | 'sessionId' | 'photoPath' | 'categoryId'>) => {
    const newItem = addItemToSession(itemData);
    if (newItem) {
        priceHistory.addPriceRecord(newItem);
    }
    
    setItemAwaitingQuantity(null);
    if (!newItem) return;

    let qtySummary = '';
    switch(itemData.pricingMode) {
        case 'per_kg': 
          if(itemData.isEstimate && itemData.estimatedFromUnits) {
            qtySummary = `${itemData.estimatedFromUnits} un (≈ ${itemData.qty.toString().replace('.',',')} kg)`;
          } else {
            qtySummary = `${itemData.qty.toString().replace('.',',')} kg`;
          }
          break;
        case 'per_g': case 'per_100g': qtySummary = `${itemData.qty} g`; break;
        default: qtySummary = `${itemData.qty} un`; break;
    }
    
    const time = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const userMessage: ChatMessageData = { id: Date.now(), sender: 'user', text: qtySummary, timestamp: time };
    const newTotal = total + itemData.subtotalCents;
    const subtotalFormatted = formatCentsToBRL(itemData.subtotalCents);
    const totalFormatted = formatCentsToBRL(newTotal);
    const confirmationText = `Anotado! ${qtySummary} de ${itemData.name}. Subtotal ${subtotalFormatted}.\n\n✅TOTAL ATUAL = ${totalFormatted}\n\nDeseja adicionar mais itens?`;
    
    const aiMessage: ChatMessageData = { id: Date.now() + 1, sender: 'ai', text: confirmationText, timestamp: time, associatedItemId: newItem.id };
    
    setMessages(prev => {
        const baseMessages = qtyPromptMessageId
            ? prev.filter(m => m.id !== qtyPromptMessageId)
            : prev;
        return [...baseMessages, userMessage, aiMessage];
    });

    setQtyPromptMessageId(null);
    const newReplies = initialQuickReplies.map(qr => (qr.action === 'delete_item' || qr.action === 'finalize') ? { ...qr, enabled: true } : qr);
    setQuickReplies(newReplies);

  }, [addItemToSession, total, initialQuickReplies, qtyPromptMessageId, priceHistory]);

  const handleSendMessage = useCallback(async (text: string | null, image: File | null, audio: Blob | null) => {
    if ((!text || !text.trim()) && !image && !audio) return;

    const currentText = text ? text.trim() : '';
    
    const contextItem = itemAwaitingPrice || itemAwaitingQuantity;
    const contextType = itemAwaitingPrice ? 'price' : (itemAwaitingQuantity ? 'quantity' : null);
    const isConversationalReply = !!contextType;

    setIsAiThinking(true);
    setQuickReplies([]);

    if (currentText || image || audio) {
      const userMessage: ChatMessageData = {
        id: Date.now(), sender: 'user', text: currentText,
        timestamp: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        image: image ? URL.createObjectURL(image) : undefined,
        audioUrl: audio ? URL.createObjectURL(audio) : undefined,
      };
      const messageList = isConversationalReply && contextType === 'quantity'
        ? messages.filter(m => m.id !== qtyPromptMessageId)
        : messages;

      setMessages([...messageList, userMessage]);

      if (isConversationalReply) {
          setItemAwaitingPrice(null);
          setItemAwaitingQuantity(null);
          setQtyPromptMessageId(null);
      }
    }
    
    setUserInput('');

    const thinkingMessageId = 'thinking-msg-' + Date.now();
    const thinkingMessage: ChatMessageData = { 
        id: thinkingMessageId, 
        sender: 'ai', 
        text: '...',
        timestamp: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    };
    setMessages(prev => [...prev, thinkingMessage]);

    try {
        const jsonResponse = await geminiService.sendMessage(
            currentText, image, audio, activeSessionItems, contextItem, contextType, total,
            preShoppingList, foundPreShoppingItems
        );
        processAiResponse(jsonResponse, thinkingMessageId);
    } catch (error: any) {
        setMessages(prev => prev.filter(m => m.id !== thinkingMessageId));
        // Use the 'error' property from the returned object if it exists, otherwise a generic message
        const errorMessage = error.error || error.message || "Ocorreu um erro desconhecido.";
        addAiMessage(`Desculpe, ${errorMessage}`); // Prepend "Desculpe,"
    } finally {
        setIsAiThinking(false);
    }
  }, [activeSessionItems, itemAwaitingPrice, itemAwaitingQuantity, processAiResponse, addAiMessage, qtyPromptMessageId, messages, total, preShoppingList, foundPreShoppingItems]);

  const chatInitialGreetingMessage: ChatMessageData = useMemo(() => {
    const greetingName = userName ? ` ${userName}` : '';
    return {
      id: 'initial-greeting',
      sender: 'ai',
      text: `Olá${greetingName}!\n\nPara eu te ajudar nas compras, é só enviar uma foto 📷 da etiqueta de preço/carrinho, escrever o item, ou usar o microfone 🎙️ para me contar o que está comprando.\nEu anoto tudo e te mostro o valor total 📈`,
      timestamp: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    };
  }, [userName]); // Depend on userName

  useEffect(() => {
    if (activeSession && isChatOpen && messages.length === 0) {
      setMessages([chatInitialGreetingMessage]);
      setQuickReplies(initialQuickReplies);
    }
  }, [activeSession, isChatOpen, messages.length, initialQuickReplies, chatInitialGreetingMessage]);

  const onCameraFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      // START NEW CHECK
      // Verificação de limite ANTES de abrir a tela de confirmação/análise
      try {
          const limitCheck = await geminiService.checkLimit('image');
          if (limitCheck && !limitCheck.allowed) {
              setFeatureLimitModal({
                  mode: 'image',
                  message: limitCheck.message || "Limite de imagens atingido.",
                  upgradeUrl: "https://mercadocam.com/#planos-premium"
              });
              if (event.target) event.target.value = ''; // Reset input
              return; // Stop execution to prevent ConfirmItemScreen from mounting
          }
      } catch (e) {
          console.error("Error checking limits", e);
          // fail open: proceed if check fails
      }
      // END NEW CHECK

      try {
        const resizedFile = await resizeImage(file, 1024, 1024, 0.8);
        setConfirmingImage(resizedFile);
      } catch (error) {
        console.error("Error resizing image:", error);
        // If resizing fails, use the original file but alert the user.
        alert("Ocorreu um erro ao otimizar a imagem. A análise pode ser mais lenta.");
        setConfirmingImage(file);
      }
    }
    if (event.target) event.target.value = '';
  };

  const handleConfirmFromCamera = (itemData: Omit<SessionItem, 'id' | 'sessionId' | 'photoPath' | 'categoryId'>, imageFile: File) => {
    const normalizedName = itemData.name.toLowerCase();
    const isMeat = MEAT_KEYWORDS.some(k => normalizedName.includes(k));
    const isBakery = BAKERY_KEYWORDS.some(k => normalizedName.includes(k));
    const isProduceByWeight = (itemData.familyId in PRODUCE_AVG_WEIGHTS_KG) && itemData.pricingMode === 'per_kg';

    if (isMeat || isBakery || isProduceByWeight) {
        const pendingItem: PendingItem = {
            id: `pending-${Date.now()}`,
            name: itemData.name,
            pricingMode: itemData.pricingMode || 'per_kg', 
            unitPriceBRL: itemData.unitPriceCents / 100,
            familyId: itemData.familyId,
            familyDisplayName: itemData.familyDisplayName,
        };
        setItemAwaitingQuantity(pendingItem);
    } else {
        const newItem = addItemToSession(itemData, imageFile);
        if (newItem) {
            priceHistory.addPriceRecord(newItem);
        }
    }
    setConfirmingImage(null);
  };

  const onChatCameraFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
        try {
            // Also apply resizing to images uploaded via chat for consistency and performance.
            const resizedFile = await resizeImage(file, 1024, 1024, 0.8);
            handleSendMessage(null, resizedFile, null);
        } catch (error) {
            console.error("Error resizing image for chat:", error);
            alert("Ocorreu um erro ao otimizar a imagem. O envio pode ser mais lento.");
            handleSendMessage(null, file, null);
        }
    }
    if (event.target) event.target.value = '';
  };

  const handleCardClick = (action: string, label: string, data?: any) => {
    if (action === 'resolve_ambiguity') {
        handleSendMessage(label, null, null);
        return;
    }
    if (action === 'photo_label') {
        setMode(RecognitionMode.TAG);
        chatFileInputRef.current?.click();
    } else if (action === 'cart_photo') {
        setMode(RecognitionMode.CART);
        chatFileInputRef.current?.click();
    } else if (action === 'finalize') {
        handleAttemptEndSession();
    } else if (action === 'delete_item') {
        if (activeSessionItems.length > 0) {
            const lastItem = [...activeSessionItems].pop();
            if (lastItem) {
                setDeletingItem(lastItem);
            }
        }
    } else if (action === 'show_list') {
        const userMessage: ChatMessageData = { 
            id: Date.now(), 
            sender: 'user', 
            text: label,
            timestamp: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) 
        };
        setMessages(prev => [...prev, userMessage]);
        const receipt = generateReceiptText(activeSessionItems, total);
        addAiMessage("Deseja adicionar mais itens à lista?", undefined, receipt);
        setQuickReplies(initialQuickReplies);
    } else {
      handleSendMessage(label, null, null);
    }
  };

  const handleFinalizeSession = useCallback(async () => {
    // Agora endSession retorna true se deu certo, false se falhou (limite)
    const success = await submitPurchase();

    if (success) {
      setShowEndSessionConfirm(false);
      setShowFinalSummary(true);
    } else {
      // Se falhou (limite atingido), fecha o modal de confirmação para mostrar o modal de limite
      setShowEndSessionConfirm(false);
    }
  }, [submitPurchase]);

  const handleFinalizeAndGoHome = () => {
    // FECHA A SESSÃO AQUI
    closeSession(); 
    setShowFinalSummary(false);
    setMessages([]);
    setQuickReplies([]);
    setItemAwaitingQuantity(null);
    setIsChatOpen(false);
  };

  if (confirmingImage) {
    return (
        <ConfirmItemScreen
            imageFile={confirmingImage}
            mode={mode}
            onConfirm={(itemData) => handleConfirmFromCamera(itemData, confirmingImage)}
            onCancel={() => setConfirmingImage(null)}
        />
    )
  }

  const getPlaceholderText = () => {
      if (lockedModes.all) return 'Assine para continuar usando o MercadoCam';
      if (lockedModes.text) return 'Limite de texto atingido — clique para assinar';

      if (itemAwaitingPrice) {
          // Check if it's an ambiguity check disguised as a price wait (context preservation)
          // Ideally we would have a distinct state, but re-using itemAwaitingPrice is safer for now.
          const normalized = normalizeProduct(itemAwaitingPrice.name, 'chat');
          if (normalized.type === 'ambiguous') {
              return `Qual o tipo de ${itemAwaitingPrice.name}?`;
          }
          return `Preço para ${itemAwaitingPrice.name}?`;
      }
      if (itemAwaitingQuantity) return `Quantidade de ${itemAwaitingQuantity.name}?`;

      return 'Digite ou use o 🎙️';
  };

  return (
    <div className="h-full flex flex-col max-w-md mx-auto">
      {activeSession ? (
        <>
          <div className="flex flex-col flex-grow min-h-0">
            {/* FIX: Corrected prop names from navigateTo... to onNavigateTo... to match component props. */}
            <Header 
              onNavigateToHistory={onNavigateToHistory} 
              onNavigateToPriceHistory={onNavigateToPriceHistory} 
              onNavigateToAnalyticsDashboard={onNavigateToAnalyticsDashboard}
              onBack={handleAttemptEndSession}
              userName={userName} // Pass userName to Header
            />
            
            <div className="px-4 flex flex-col flex-grow min-h-0">
              <div className="bg-surface-dark p-3 rounded-3xl text-center mb-4 shrink-0">
                    <p className="text-text-secondary text-sm">Total da compra</p>
                    <AnimatedCounter value={total} />
              </div>

              {preShoppingList.length > 0 && (
                <PreShoppingListTracker
                  list={preShoppingList}
                  foundItems={foundPreShoppingItems}
                  onClear={() => handleSendMessage("limpar lista", null, null)}
                />
              )}

              <div className="flex-grow overflow-y-auto mb-4">
                <AnimatePresence>
                  {activeSessionItems.length > 0 ? (
                    <motion.div layout className="space-y-2">
                      {activeSessionItems.map(item => (
                        <motion.div
                          key={item.id}
                          layout
                          initial={{ opacity: 0, y: 20, scale: 0.95 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, x: -20, transition: { duration: 0.2 } }}
                          className="flex items-center bg-surface-dark p-3 rounded-xl space-x-3"
                        >
                          <div className="flex-grow">
                            <p className="font-semibold text-sm text-text-primary">
                                {item.name}{item.volume_ml ? ` ${formatVolume(item.volume_ml)}` : ''}
                                {item.isEstimate && (
                                    <span className="ml-2 text-xs font-normal text-accent-start/80">(estimado)</span>
                                )}
                            </p>
                            <p className="text-xs text-text-secondary">{formatItemSummary(item)}</p>
                          </div>
                          <div className="flex items-center space-x-2 shrink-0">
                            <p className="font-bold text-text-primary text-right w-24 tabular-nums">{formatCentsToBRL(item.subtotalCents)}</p>
                            <div className="flex items-center rounded-full bg-primary-dark/50 p-1 space-x-1">
                                <button 
                                    onClick={() => updateItemQuantity(item.id, -1)}
                                    disabled={item.pricingMode !== 'per_unit'}
                                    className="w-7 h-7 rounded-full text-white/60 hover:bg-white/10 hover:text-white flex items-center justify-center transition-all disabled:opacity-30 disabled:pointer-events-none"
                                    aria-label={`Diminuir quantidade de ${item.name}`}
                                >
                                    <i className="fa-solid fa-minus"></i>
                                </button>
                                <button
                                    onClick={() => updateItemQuantity(item.id, 1)}
                                    disabled={item.pricingMode !== 'per_unit'}
                                    className="w-7 h-7 rounded-full text-white/60 hover:bg-white/10 hover:text-white flex items-center justify-center transition-all disabled:opacity-30 disabled:pointer-events-none"
                                    aria-label={`Aumentar quantidade de ${item.name}`}
                                >
                                    <i className="fa-solid fa-plus"></i>
                                </button>
                                <button
                                    onClick={() => setEditingItem(item)}
                                    className="w-7 h-7 rounded-full text-white/60 hover:bg-white/10 hover:text-white flex items-center justify-center transition-all"
                                    aria-label={`Editar ${item.name}`}
                                >
                                    <i className="fa-solid fa-pencil text-xs"></i>
                                </button>
                                <div className="w-px h-5 bg-white/10"></div>
                                <button
                                    onClick={() => setDeletingItem(item)}
                                    className="w-7 h-7 rounded-full text-white/60 hover:bg-red-800/80 hover:text-white flex items-center justify-center transition-all"
                                    aria-label={`Excluir ${item.name}`}
                                >
                                    <i className="fa-solid fa-trash-can text-xs"></i>
                                </button>
                            </div>
                          </div>
                        </motion.div>
                      ))}
                    </motion.div>
                  ) : (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="h-full flex flex-col items-center justify-center text-center text-text-secondary p-4"
                    >
                      <i className="fa-solid fa-list-ul text-4xl mb-3"></i>
                      <p className="font-semibold">Sua lista está vazia</p>
                      <p className="text-sm">Use a câmera ou o MercadoCam Chat para adicionar itens.</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="shrink-0">
                  {/* Premium Promo Banner (Conditional) */}
                  <AnimatePresence>
                    {(lockedModes.all || lockedModes.image) && (
                        <motion.div 
                            initial={{ opacity: 0, y: 10, height: 0 }}
                            animate={{ opacity: 1, y: 0, height: 'auto' }}
                            exit={{ opacity: 0, y: 10, height: 0 }}
                            className="mb-4"
                        >
                            <div className="bg-gradient-to-r from-accent-start/20 to-accent-end/20 border border-accent-start/30 p-4 rounded-2xl relative overflow-hidden">
                                <div className="relative z-10 flex flex-col items-center text-center">
                                    <p className="text-sm font-semibold text-text-primary mb-3">
                                        Tenha acesso a mais opção de Tirar fotos da etiqueta ou carrinho nos planos premium 👇
                                    </p>
                                    <a 
                                        href="https://mercadocam.com/#planos-premium" 
                                        target="_blank" 
                                        rel="noopener noreferrer"
                                        className="w-full bg-gradient-to-r from-accent-start to-accent-end text-primary-dark font-bold py-2.5 rounded-xl text-sm shadow-lg shadow-accent-start/20 flex items-center justify-center hover:scale-[1.02] transition-transform"
                                    >
                                        <i className="fa-solid fa-crown mr-2"></i> Ver Planos Premium
                                    </a>
                                </div>
                            </div>
                        </motion.div>
                    )}
                  </AnimatePresence>

                  <SegmentedControl<RecognitionMode> 
                    options={[RecognitionMode.TAG, RecognitionMode.CART]}
                    selected={mode}
                    onSelect={setMode}
                  />

                  <input type="file" accept="image/*" ref={fileInputRef} onChange={onCameraFileChange} className="hidden" />
                  <div className="py-3">
                    <button 
                      onClick={() => {
                        if (lockedModes.all || lockedModes.image) {
                            window.open("https://mercadocam.com/#planos-premium", "_blank");
                            return;
                        }
                        fileInputRef.current?.click();
                      }}
                      className={
                        "w-full p-4 border-2 border-dashed rounded-3xl flex flex-col items-center justify-center transition-all " +
                        ((lockedModes.all || lockedModes.image)
                          ? "border-red-500/50 bg-red-900/10 text-red-300 hover:bg-red-900/20 cursor-pointer" // Changed cursor to pointer for the link action
                          : "border-surface-dark text-text-secondary hover:bg-surface-dark hover:border-accent-start")
                      }
                    >
                      { (lockedModes.all || lockedModes.image) ? (
                          <div className="w-16 h-16 rounded-full border-2 border-red-400 bg-red-900/10 flex items-center justify-center relative overflow-hidden mb-2">
                              <i className="fa-solid fa-camera text-3xl text-red-400"></i>
                          </div>
                      ) : (
                          <div className="relative mb-2">
                              <i className="fa-solid fa-camera text-3xl"></i>
                          </div>
                      )}
                      <span className="font-semibold text-sm">
                        {(lockedModes.all || lockedModes.image)
                          ? "Desbloquear análise de fotos" // Shortened for button context
                          : (mode === RecognitionMode.TAG ? "Analisar Etiqueta" : "Analisar Carrinho")}
                      </span>
                    </button>
                  </div>
              </div>
            </div>
          </div>

          <footer className="px-4 py-3 bg-primary-dark shrink-0">
             <button onClick={handleAttemptEndSession} className="w-full px-3 py-4 text-sm font-bold bg-red-800/60 hover:bg-red-700/80 transition-colors rounded-2xl text-text-primary disabled:opacity-50 disabled:hover:bg-red-800/60">
                Encerrar Compra
             </button>
          </footer>
          
          <AnimatePresence>
            {!isChatOpen && (
              <motion.button
                initial={{ scale: 0, y: 50 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0, y: 50 }}
                transition={{ type: 'spring', stiffness: 200, damping: 20 }}
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                onClick={() => setIsChatOpen(true)}
                className="absolute bottom-24 right-4 w-16 h-16 rounded-full bg-gradient-to-r from-accent-start to-accent-end text-primary-dark text-2xl flex items-center justify-center shadow-lg shadow-accent-start/30 z-20"
                aria-label="Abrir Smart Chat"
              >
                <i className="fa-solid fa-comments"></i>
              </motion.button>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {isChatOpen && (
              <motion.div
                key="chat-window"
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'tween', ease: 'easeInOut', duration: 0.4 }}
                className="fixed inset-0 bg-primary-dark flex flex-col z-10 h-[100dvh]"
              >
                <header className="flex justify-between items-center p-4 shrink-0 border-b border-surface-dark">
                  <div>
                      <h2 className="text-xl font-bold text-text-primary">MercadoCam Chat</h2>
                       <span className="font-bold text-xs bg-clip-text text-transparent bg-gradient-to-r from-accent-start to-accent-end">
                          Total {formatCentsToBRL(total)}
                      </span>
                  </div>
                  <button onClick={() => setIsChatOpen(false)} className="p-2 text-text-secondary hover:text-text-primary">
                    <i className="fa-solid fa-chevron-down text-2xl"></i>
                  </button>
                </header>
                
                <main className="flex-grow p-4 overflow-y-auto flex flex-col">
                  <div className="flex-grow space-y-2">
                      <AnimatePresence>
                      {messages.map(msg => {
                        const associatedItem = msg.associatedItemId ? activeSessionItems.find(i => i.id === msg.associatedItemId) : null;
                        const isUnitItem = associatedItem && (associatedItem.pricingMode === 'per_unit' || !associatedItem.pricingMode);
                        const isEstimatedUnitItem = associatedItem && associatedItem.isEstimate && associatedItem.estimatedFromUnits;
                        const canShowStepper = associatedItem && msg.sender === 'ai' && (isUnitItem || isEstimatedUnitItem);

                        return (
                          <React.Fragment key={msg.id}>
                            <motion.div
                                layout
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, x: -10 }}
                            >
                                <ChatMessage message={msg} />
                            </motion.div>
                             {canShowStepper && (
                                <motion.div
                                  layout
                                  initial={{ opacity: 0, y: -10 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  className="flex justify-end pr-2 pt-1"
                                >
                                  <div className="flex items-center justify-center bg-surface-dark p-1 rounded-2xl border border-white/10">
                                      <button onClick={() => isEstimatedUnitItem ? handleEstimatedQuantityChangeFromChat(associatedItem.id, -1) : handleQuantityChangeFromChat(associatedItem.id, -1)} className="w-10 h-10 text-xl text-accent-start rounded-full hover:bg-white/10 transition-colors" aria-label={`Diminuir quantidade de ${associatedItem.name}`}>
                                          <i className="fa-solid fa-minus"></i>
                                      </button>
                                      <span className="text-xl font-bold w-16 text-center text-text-primary tabular-nums">
                                        {isEstimatedUnitItem ? associatedItem.estimatedFromUnits : associatedItem.qty}
                                      </span>
                                      <button onClick={() => isEstimatedUnitItem ? handleEstimatedQuantityChangeFromChat(associatedItem.id, 1) : handleQuantityChangeFromChat(associatedItem.id, 1)} className="w-10 h-10 text-xl text-accent-start rounded-full hover:bg-white/10 transition-colors" aria-label={`Aumentar quantidade de ${associatedItem.name}`}>
                                          <i className="fa-solid fa-plus"></i>
                                      </button>
                                  </div>
                                </motion.div>
                            )}
                          </React.Fragment>
                        );
                      })}
                      </AnimatePresence>
                      <div ref={messagesEndRef} />
                  </div>
                </main>
                
                <div className="shrink-0 border-t border-surface-dark">
                    <QuickReplies cards={quickReplies} onCardClick={handleCardClick} />
                    <footer className="px-4 pt-2 pb-4 bg-primary-dark">
                        <div className="flex items-end space-x-2 bg-surface-dark p-2 rounded-2xl">
                            <input type="file" accept="image/*" ref={chatFileInputRef} onChange={onChatCameraFileChange} className="hidden" />
                            <button onClick={() => chatFileInputRef.current?.click()} disabled={isAiThinking} className="w-12 h-12 flex-shrink-0 bg-primary-dark/50 rounded-xl text-accent-start flex items-center justify-center text-xl hover:opacity-90 transition-opacity disabled:opacity-50">
                                <i className="fa-solid fa-camera"></i>
                            </button>
                            
                            <div className="flex-grow flex items-center">
                                <textarea
                                    ref={textareaRef}
                                    rows={1}
                                    value={userInput}
                                    onChange={e => setUserInput(e.target.value)}
                                    placeholder={getPlaceholderText()}
                                    disabled={isAiThinking || lockedModes.text || lockedModes.all}
                                    maxLength={150}
                                    className={
                                      "w-full bg-transparent p-3 text-base focus:outline-none text-text-primary placeholder:text-text-secondary resize-none overflow-y-auto max-h-24" +
                                      ((lockedModes.text || lockedModes.all) ? " opacity-50 cursor-not-allowed" : "")
                                    }
                                    autoFocus
                                />

                                <div className={lockedModes.audio || lockedModes.all ? "opacity-100" : ""}>
                                    {(lockedModes.audio || lockedModes.all) ? (
                                        <button 
                                            onClick={() => setFeatureLimitModal({
                                                mode: 'audio',
                                                message: 'Tenha acesso a mais opção de gravador de voz nos planos premium.',
                                                upgradeUrl: 'https://mercadocam.com/#planos-premium'
                                            })} 
                                            className="w-12 h-12 flex-shrink-0 bg-primary-dark/50 rounded-full text-red-400 flex items-center justify-center text-xl border border-red-400/30 relative overflow-hidden"
                                        >
                                             <i className="fa-solid fa-microphone"></i>
                                             <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                                <div className="w-[150%] h-0.5 bg-red-400 -rotate-45"></div>
                                             </div>
                                        </button>
                                    ) : (
                                        <MicrophoneButton
                                            onAudioSend={(blob) => {
                                                handleSendMessage(null, null, blob);
                                            }}
                                        />
                                    )}
                                </div>
                            </div>

                            {/* 🔒 Botão ENVIAR respeitando travas de texto/all */}
                            <button
                                onClick={() => handleSendMessage(userInput, null, null)}
                                disabled={isAiThinking || !userInput || lockedModes.text || lockedModes.all}
                                className="w-12 h-12 flex-shrink-0 bg-accent-start rounded-xl text-primary-dark flex items-center justify-center text-xl hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                            >
                                <i className="fa-solid fa-paper-plane"></i>
                            </button>
                        </div>
                    </footer>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

            <AnimatePresence>
                {deletingItem && (
                    <DeleteConfirmationModal
                        item={deletingItem}
                        onConfirm={(itemId, qtyToRemove) => {
                            const item = activeSessionItems.find(i => i.id === itemId);
                            if (item) {
                                const itemsBeingRemoved = qtyToRemove ?? item.qty;
                                const priceReduction = item.unitPriceCents * itemsBeingRemoved;
                                const newTotal = total - priceReduction;

                                let baseText = '';
                                if (qtyToRemove && qtyToRemove < item.qty) {
                                    const unitStr = qtyToRemove === 1 ? 'unidade' : 'unidades';
                                    baseText = `Ok, ${qtyToRemove} ${unitStr} de "${item.name}" removida(s). Restam ${item.qty - qtyToRemove}.`;
                                } else {
                                    baseText = `Item "${item.name}" removido.`;
                                }
                                const fullText = getConfirmationTextWithTotal(baseText, newTotal);
                                addAiMessage(fullText);
                            }
                            removeItemFromSession(itemId, qtyToRemove);
                            setDeletingItem(null);
                        }}
                        onCancel={() => setDeletingItem(null)}
                    />
                )}
            </AnimatePresence>

            <AnimatePresence>
                {editingItem && (
                    <EditItemModal
                        item={editingItem}
                        onConfirm={(updatedData) => {
                            updateItem(editingItem.id, updatedData);
                            setEditingItem(null);
                        }}
                        onCancel={() => setEditingItem(null)}
                    />
                )}
            </AnimatePresence>
            
            <AnimatePresence>
                {showMissingItemsWarning && (
                    <MissingItemsWarningModal
                        missingItems={missingListItems}
                        onContinueShopping={() => setShowMissingItemsWarning(false)}
                        onForceFinish={handleForceEndSession}
                    />
                )}
            </AnimatePresence>

            <AnimatePresence>
                {showEndSessionConfirm && (
                    <EndSessionConfirmationModal
                        onConfirm={handleFinalizeSession}
                        onCancel={() => setShowEndSessionConfirm(false)}
                    />
                )}
            </AnimatePresence>

            {/* MODAL DE LIMITE DE PLANO - COMPRA (Hook) */}
            <AnimatePresence>
              {sessionLimitError && (
                <UsageLimitModal
                  mode="purchase"
                  message={sessionLimitError.message}
                  upgradeUrl={sessionLimitError.upgradeUrl}
                  onClose={clearSessionLimitError}
                />
              )}
            </AnimatePresence>

            {/* MODAL DE LIMITE DE PLANO - AUDIO/TEXTO/IMAGEM (Local) */}
            <AnimatePresence>
              {featureLimitModal && (
                <UsageLimitModal
                  mode={featureLimitModal.mode}
                  message={featureLimitModal.message}
                  upgradeUrl={featureLimitModal.upgradeUrl}
                  onClose={() => setFeatureLimitModal(null)}
                />
              )}
            </AnimatePresence>

            <AnimatePresence>
              {showFinalSummary && (
                <FinalPurchaseSummaryScreen
                  items={activeSessionItems}
                  totalCents={total}
                  onGoHome={handleFinalizeAndGoHome}
                />
              )}
            </AnimatePresence>

            <AnimatePresence>
                {itemAwaitingQuantity && (
                    <ItemDetailsModal
                        item={itemAwaitingQuantity}
                        onCancel={() => setItemAwaitingQuantity(null)}
                        onConfirm={handlePendingItemConfirm}
                    />
                )}
            </AnimatePresence>

        </>
      ) : (
        // FIX: Corrected prop names from navigateTo... to onNavigateTo... to match component props.
        <WelcomeScreen 
          onStart={startSession} 
          onNavigateToHistory={onNavigateToHistory} 
          onNavigateToPriceHistory={onNavigateToPriceHistory}
          onNavigateToAnalyticsDashboard={onNavigateToAnalyticsDashboard}
          onNavigateToHelp={onNavigateToHelp}
          onNavigateToProfile={onNavigateToProfile}
          userName={userName} // Pass userName to WelcomeScreen
        />
      )}
    </div>
  );
};

export default HomeScreen;