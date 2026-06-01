import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Session, SessionItem } from '../types';
import { formatCentsToBRL } from '../utils/currency';
import { authService } from '../services/authService';
import purchaseService from '../services/purchaseService';
import { CATEGORY_RULES, classifyCategory } from '../services/categoryService';

// Mapa de cores por categoria (consistente com AnalyticsDashboard)
const CATEGORY_COLORS: { [key: string]: string } = {
    acougue: '#EF4444',
    mercearia: '#F97316',
    hortifruti: '#22C55E',
    laticinios: '#3B82F6',
    higiene: '#E5E7EB',
    limpeza: '#8B5CF6',
    padaria: '#A16207',
    bebidas: '#EAB308',
    congelados: '#06B6D4',
    outros: '#6B7280',
};

// Helper function to format volume
const formatVolume = (ml: number): string => {
    if (ml >= 1000) {
        return `${(ml / 1000).toString().replace('.', ',')} L`;
    }
    return `${ml} ml`;
};

// Helper function to format item details consistently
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

// Converte um ISO qualquer em "YYYY-MM-DD" no HORÁRIO LOCAL
const getLocalDayKey = (isoString: string): string => {
    const d = new Date(isoString);
    const year = d.getFullYear();
    const month = d.getMonth() + 1; // 0–11
    const day = d.getDate();

    const mm = String(month).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    return `${year}-${mm}-${dd}`;
};

function adaptBackendPurchases(backendPurchases: any[]): { sessions: Session[]; items: SessionItem[] } {
    let sessionIdCounter = 1;
    let itemIdCounter = 1;

    const sessionsAdapted: Session[] = [];
    const itemsAdapted: SessionItem[] = [];

    backendPurchases.forEach((p) => {
        const sessionId = sessionIdCounter++;

        // usa a data REAL que veio do backend
        const createdAt: string =
            p.createdAt ||
            p.created_at ||
            p.date ||
            new Date().toISOString();

        // 👉 tenta descobrir o total em CENTAVOS de várias formas
        let totalCents = 0;

        if (typeof p.totalCents === 'number') {
            totalCents = Math.round(p.totalCents);
        } else if (typeof p.total_cents === 'number') {
            totalCents = Math.round(p.total_cents);
        } else if (typeof p.total === 'number') {
            // se vier em reais
            totalCents = Math.round(p.total * 100);
        } else if (Array.isArray(p.items)) {
            // se não vier nenhum total, soma pelos itens
            const subtotalFromItems = p.items.reduce((acc: number, it: any) => {
                const subtotal = typeof it.subtotal === 'number'
                    ? it.subtotal
                    : typeof it.subtotalCents === 'number'
                        ? it.subtotalCents / 100
                        : typeof it.total === 'number'
                            ? it.total
                            : 0;
                return acc + subtotal;
            }, 0);
            totalCents = Math.round(subtotalFromItems * 100);
        }

        sessionsAdapted.push({
            id: sessionId,
            dateIso: createdAt,  // 👈 horário real preservado
            totalCents,
        } as Session);

        if (Array.isArray(p.items)) {
            p.items.forEach((it: any) => {
                const subtotal = typeof it.subtotal === 'number'
                    ? it.subtotal
                    : typeof it.subtotalCents === 'number'
                        ? it.subtotalCents / 100
                        : typeof it.total === 'number'
                            ? it.total
                            : 0;

                const unitPrice = typeof it.unitPrice === 'number'
                    ? it.unitPrice
                    : typeof it.unitPriceCents === 'number'
                        ? it.unitPriceCents / 100
                        : subtotal;

                const name = it.name || it.familyDisplayName || 'Item';
                
                // 🔥 Tenta classificar se não tiver categoria ou se for "outros"
                // Importante: Isso garante que itens antigos como "Refrigerante" ganhem o ícone certo.
                let categoryId = it.categoryId || it.category_id;
                
                // Se não tem categoria, ou é "outros", tenta reclassificar pelo nome
                if (!categoryId || categoryId === 'outros') {
                    const detected = classifyCategory(name);
                    if (detected !== 'outros') {
                        categoryId = detected;
                    }
                }
                
                // Fallback final
                if (!categoryId) categoryId = 'outros';

                itemsAdapted.push({
                    id: String(itemIdCounter++), // Ensure ID is a string
                    sessionId,
                    name: name,
                    qty: it.quantity ?? it.qty ?? 1,
                    subtotalCents: Math.round(subtotal * 100),
                    unitPriceCents: Math.round(unitPrice * 100),
                    pricingMode: it.pricingMode || 'per_unit',
                    volume_ml: it.volume_ml || null,
                    isEstimate: false,
                    estimatedFromUnits: null,
                    categoryId: categoryId,
                } as any as SessionItem);
            });
        }
    });

    return { sessions: sessionsAdapted, items: itemsAdapted };
}

const ShareModal: React.FC<{
  shareText: string;
  itemCount: number;
  totalCents: number;
  date: Date;
  onClose: () => void;
}> = ({ shareText, itemCount, totalCents, date, onClose }) => {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied'>('idle');

  const handleGenericShare = useCallback(async () => {
      const dateStr = date.toLocaleDateString('pt-BR');
      if (navigator.share) {
          try {
              await navigator.share({ title: `Minha Compra de ${dateStr}`, text: shareText });
          } catch(e) { console.error("Share failed", e); }
      } else {
          alert("A função de compartilhar não é suportada neste navegador.");
      }
  }, [shareText, date]);

  const handleShareWhatsApp = useCallback(() => {
    const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`;
    window.open(whatsappUrl, '_blank');
  }, [shareText]);

  const handleCopyToClipboard = useCallback(() => {
    navigator.clipboard.writeText(shareText).then(() => {
      setCopyStatus('copied');
      setTimeout(() => setCopyStatus('idle'), 2000);
    }).catch(err => {
      console.error('Failed to copy text: ', err);
      alert('Falha ao copiar texto.');
    });
  }, [shareText]);

  return (
    <motion.div
      key="share-modal"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="absolute inset-0 bg-primary-dark/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 25 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-surface-dark rounded-3xl p-6 w-full max-w-sm shadow-2xl border border-white/10"
      >
        <h2 className="text-xl font-bold text-center mb-2">Compartilhar Resumo</h2>
        <p className="text-text-secondary text-center mb-6">
            {date.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
        </p>

        <div className="bg-primary-dark/50 rounded-2xl p-4 space-y-2 mb-6">
          <div className="flex justify-between items-center">
            <span className="text-text-secondary">Total de itens</span>
            <span className="font-bold">{itemCount}</span>
          </div>
          <div className="border-t border-white/10 my-2"></div>
          <div className="flex justify-between items-center text-xl">
            <span className="font-bold">TOTAL DO DIA</span>
            <span className="font-bold text-transparent bg-clip-text bg-gradient-to-r from-accent-start to-accent-end">
              {formatCentsToBRL(totalCents)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 mb-6">
            <button onClick={handleShareWhatsApp} className="flex flex-col items-center justify-center p-3 rounded-2xl bg-green-500/10 text-green-300 hover:bg-green-500/20 transition-colors">
                <i className="fa-brands fa-whatsapp text-xl"></i>
                <span className="text-xs mt-1 font-semibold">WhatsApp</span>
            </button>
              <button onClick={handleCopyToClipboard} className="flex flex-col items-center justify-center p-3 rounded-2xl bg-blue-500/10 text-blue-300 hover:bg-blue-500/20 transition-colors">
                <i className="fa-solid fa-copy text-xl"></i>
                <span className="text-xs mt-1 font-semibold">{copyStatus === 'copied' ? 'Copiado!' : 'Copiar'}</span>
            </button>
              <button onClick={handleGenericShare} className="flex flex-col items-center justify-center p-3 rounded-2xl bg-gray-500/10 text-gray-300 hover:bg-gray-500/20 transition-colors">
                <i className="fa-solid fa-share-nodes text-xl"></i>
                <span className="text-xs mt-1 font-semibold">Outros</span>
            </button>
        </div>
        
        <button onClick={onClose} className="w-full font-bold py-3 rounded-2xl bg-white/10 text-text-primary hover:bg-white/20 transition-colors">
            Fechar
        </button>
      </motion.div>
    </motion.div>
  );
};

interface HistoryScreenProps {
  onBack: () => void;
}

const SessionDetailView: React.FC<{
  session: Session;
  items: SessionItem[];
  onBack: () => void;
}> = ({ session, items, onBack }) => {
    const sessionDate = new Date(session.dateIso);
    const [isSharing, setIsSharing] = useState(false);

    const shareText = useMemo(() => {
        const dateDisplay = sessionDate.toLocaleString('pt-BR', {day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'});
        return `Resumo da minha compra (${dateDisplay}):\nTotal: ${formatCentsToBRL(session.totalCents)}\n\nItens:\n${items.map(i => `- ${i.name} (${formatItemSummary(i)}) = ${formatCentsToBRL(i.subtotalCents)}`).join('\n')}`;
    }, [items, session, sessionDate]);
    
    // Reverted to simple icon logic as requested
    const renderCategoryIcon = (categoryId: string, iconClass: string, color: string) => {
        return <i className={`${iconClass} text-lg`} style={{ color: color }}></i>;
    };

    return (
        <motion.div
            key="detail"
            initial={{ opacity: 0, x: '100%' }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: '100%' }}
            transition={{ type: 'tween', ease: 'easeInOut', duration: 0.3 }}
            className="absolute inset-0 bg-primary-dark flex flex-col"
        >
            <header className="flex items-center p-4 shrink-0">
                <button onClick={onBack} className="p-2 -ml-2 text-text-secondary hover:text-text-primary">
                    <i className="fa-solid fa-arrow-left text-2xl"></i>
                </button>
                <div className="text-center mx-auto">
                    <h1 className="text-lg font-bold text-text-primary">Detalhes da Compra</h1>
                    <p className="text-sm text-text-secondary">
                        {sessionDate.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}
                    </p>
                </div>
                 <div className="w-8"></div>
            </header>
            
            <div className="flex-grow overflow-y-auto px-4 pb-4 space-y-2">
                {items.map(item => {
                    const categoryId = item.categoryId || 'outros';
                    const categoryRule = CATEGORY_RULES.find(r => r.id === categoryId);
                    const iconClass = categoryRule?.icon || 'fa-solid fa-tags';
                    const color = CATEGORY_COLORS[categoryId] || '#6B7280';

                    return (
                        <div key={item.id} className="flex items-center bg-surface-dark p-3 rounded-xl space-x-3">
                            <div 
                                className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                                style={{ backgroundColor: `${color}20` }}
                            >
                                {renderCategoryIcon(categoryId, iconClass, color)}
                            </div>
                            <div className="flex-grow">
                                <p className="font-semibold text-sm text-text-primary">{item.name}{item.volume_ml ? ` ${formatVolume(item.volume_ml)}` : ''}</p>
                                <p className="text-xs text-text-secondary">{formatItemSummary(item)}</p>
                            </div>
                            <p className="font-bold text-text-primary">{formatCentsToBRL(item.subtotalCents)}</p>
                        </div>
                    );
                })}
                {items.length === 0 && (
                    <div className="text-center text-text-secondary py-8">
                        <p>Nenhum item encontrado nesta compra.</p>
                    </div>
                )}
            </div>

            <footer className="p-4 shrink-0 bg-primary-dark border-t border-surface-dark">
                <div className="bg-surface-dark rounded-2xl p-4 flex items-center justify-between">
                    <span className="font-bold text-xl text-text-primary">TOTAL GERAL</span>
                    <div className="flex items-center">
                        <button 
                            onClick={() => setIsSharing(true)} 
                            className="w-8 h-8 rounded-full bg-accent-end/10 text-accent-end flex items-center justify-center hover:bg-accent-end/20 transition-colors mr-4"
                            aria-label="Compartilhar"
                        >
                            <i className="fa-solid fa-share-nodes text-sm"></i>
                        </button>
                        <span className="font-bold text-xl text-transparent bg-clip-text bg-gradient-to-r from-accent-start to-accent-end">
                            {formatCentsToBRL(session.totalCents)}
                        </span>
                    </div>
                </div>
            </footer>

            <AnimatePresence>
              {isSharing && (
                <ShareModal
                  shareText={shareText}
                  itemCount={items.length}
                  totalCents={session.totalCents}
                  date={sessionDate}
                  onClose={() => setIsSharing(false)}
                />
              )}
            </AnimatePresence>
        </motion.div>
    );
};

const DaySessionListView: React.FC<{
  dateString: string;
  sessions: Session[];
  allItems: SessionItem[];
  onBack: () => void;
  onSelectSession: (id: number) => void;
}> = ({ dateString, sessions, allItems, onBack, onSelectSession }) => {
    const [isSharing, setIsSharing] = useState(false);
    const date = new Date(dateString + 'T12:00:00Z'); // Use UTC noon to avoid timezone issues

    const { dailyItems, dailyTotal } = useMemo(() => {
        const sessionIds = sessions.map(s => s.id);
        const items = allItems.filter(item => sessionIds.includes(item.sessionId));
        const total = items.reduce((sum, item) => sum + item.subtotalCents, 0);
        return { dailyItems: items, dailyTotal: total };
    }, [sessions, allItems]);

    const shareText = useMemo(() => {
        const dateDisplay = date.toLocaleDateString('pt-BR', {day: '2-digit', month: '2-digit', year: 'numeric'});
        return `Resumo da minha compra (${dateDisplay}):\nTotal: ${formatCentsToBRL(dailyTotal)}\n\nItens:\n${dailyItems.map(i => `- ${i.name} (${formatItemSummary(i)}) = ${formatCentsToBRL(i.subtotalCents)}`).join('\n')}`;
    }, [dailyItems, dailyTotal, date]);
    
    return (
        <motion.div
            key="day-list"
            initial={{ opacity: 0, x: '100%' }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: '100%' }}
            transition={{ type: 'tween', ease: 'easeInOut', duration: 0.3 }}
            className="absolute inset-0 bg-primary-dark flex flex-col"
        >
            <header className="flex items-center p-4 shrink-0">
                <button onClick={onBack} className="p-2 -ml-2 text-text-secondary hover:text-text-primary">
                    <i className="fa-solid fa-arrow-left text-2xl"></i>
                </button>
                <div className="text-center mx-auto flex items-center justify-center gap-2">
                    <i className="fa-solid fa-calendar-days text-accent-start text-lg"></i>
                    <h1 className="text-lg font-bold text-text-primary">Compras do Dia</h1>
                </div>
                <div className="w-8"></div>
            </header>
            
            <div className="text-center mb-4">
                 <p className="text-sm text-text-secondary">
                    {date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}
                </p>
            </div>
            
            <div className="flex-grow overflow-y-auto px-4 pb-4">
                <div className="space-y-3">
                    {sessions.map(session => (
                        <motion.button
                            key={session.id}
                            onClick={() => onSelectSession(session.id)}
                            className="w-full bg-surface-dark p-4 rounded-2xl text-left hover:bg-white/10 transition-colors"
                            whileTap={{ scale: 0.98 }}
                        >
                            <div className="flex justify-between items-center">
                                <div>
                                    <p className="font-bold text-text-primary">Compra às {new Date(session.dateIso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>
                                </div>
                                <div className="flex items-center space-x-2">
                                    <p className="font-bold text-lg text-text-primary">{formatCentsToBRL(session.totalCents)}</p>
                                    <i className="fa-solid fa-chevron-right text-text-secondary"></i>
                                </div>
                            </div>
                        </motion.button>
                    ))}
                    {sessions.length === 0 && (
                        <div className="text-center text-text-secondary py-8">
                            <p>Nenhuma compra encontrada para este dia.</p>
                        </div>
                    )}
                </div>
            </div>

            <AnimatePresence>
              {isSharing && (
                <ShareModal
                  shareText={shareText}
                  itemCount={dailyItems.length}
                  totalCents={dailyTotal}
                  date={date}
                  onClose={() => setIsSharing(false)}
                />
              )}
            </AnimatePresence>
            
            <AnimatePresence>
                {sessions.length > 0 && (
                    <motion.button
                        initial={{ scale: 0, y: 50 }}
                        animate={{ scale: 1, y: 0 }}
                        exit={{ scale: 0, y: 50 }}
                        transition={{ type: 'spring', stiffness: 200, damping: 20 }}
                        whileHover={{ scale: 1.1 }}
                        whileTap={{ scale: 0.9 }}
                        onClick={() => setIsSharing(true)}
                        className="absolute bottom-6 right-6 w-16 h-16 rounded-full bg-gradient-to-r from-accent-start to-accent-end text-primary-dark text-2xl flex items-center justify-center shadow-lg shadow-accent-start/30 z-20"
                        aria-label="Compartilhar resumo do dia"
                    >
                        <i className="fa-solid fa-share-nodes"></i>
                    </motion.button>
                )}
            </AnimatePresence>
        </motion.div>
    );
};

const CalendarView: React.FC<{
  sessions: Session[];
  onBack: () => void;
  onSelectSession: (id: number) => void;
  onSelectDate: (dateString: string) => void;
}> = ({ sessions, onBack, onSelectSession, onSelectDate }) => {
    const [currentDate, setCurrentDate] = useState(new Date());

    const sessionsByDay = useMemo(() => {
        const grouped: { [key: string]: Session[] } = {};
        sessions.forEach(session => {
            const dayKey = getLocalDayKey(session.dateIso);
            if (!grouped[dayKey]) grouped[dayKey] = [];
            grouped[dayKey].push(session);
        });
        return grouped;
    }, [sessions]);

    const { calendarDays, monthName, year, monthlyTotal } = useMemo(() => {
        const year = currentDate.getFullYear();
        const month = currentDate.getMonth();
        const monthName = new Date(year, month).toLocaleDateString('pt-BR', { month: 'long' });
        
        const firstDayOfMonth = new Date(year, month, 1);
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const startDayOfWeek = firstDayOfMonth.getDay();

        const days: any[] = [];
        for (let i = 0; i < startDayOfWeek; i++) {
            days.push({ key: `prev-${i}`, empty: true });
        }

        let total = 0;
        for (let i = 1; i <= daysInMonth; i++) {
            const date = new Date(year, month, i);
            const mm = String(month + 1).padStart(2, '0');
            const dd = String(i).padStart(2, '0');
            const dayKey = `${year}-${mm}-${dd}`;

            const daySessions = sessionsByDay[dayKey];
            if (daySessions) {
                total += daySessions.reduce((sum, s) => sum + s.totalCents, 0);
            }

            days.push({ key: dayKey, day: i, hasSessions: !!daySessions });
        }

        return {
            calendarDays: days,
            monthName: monthName.charAt(0).toUpperCase() + monthName.slice(1),
            year,
            monthlyTotal: total
        };
    }, [currentDate, sessionsByDay]);

    const handlePrevMonth = () => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
    const handleNextMonth = () => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));
    
    const handleDayClick = (dayKey: string) => {
        // Even if hasSessions is false, let it open to show "empty" state if logic is mismatched,
        // but we disabled the button below. Let's ensure consistency.
        const daySessions = sessionsByDay[dayKey];
        if (daySessions && daySessions.length > 0) {
            onSelectDate(dayKey);
        }
    };

    const WEEK_DAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

    return (
        <motion.div
            key="calendar"
            initial={{ opacity: 0, x: '-100%' }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: '-100%' }}
            transition={{ type: 'tween', ease: 'easeInOut', duration: 0.3 }}
            className="absolute inset-0 bg-primary-dark flex flex-col"
        >
            <header className="flex items-center p-4 shrink-0">
                <button onClick={onBack} className="p-2 -ml-2 text-text-secondary hover:text-text-primary">
                    <i className="fa-solid fa-arrow-left text-2xl"></i>
                </button>
                <h1 className="flex-1 text-center text-lg font-bold text-text-primary flex items-center justify-center gap-2">
                    <i className="fa-solid fa-calendar-days text-accent-start"></i>
                    Histórico de Compras
                </h1>
                <div className="w-8" />
            </header>

            <div className="px-4 pb-4 flex-grow overflow-y-auto">
                <div className="bg-surface-dark rounded-2xl p-4 mb-4 flex flex-col items-center">
                    <div className="flex items-center justify-between w-full mb-2">
                        <button onClick={handlePrevMonth} className="p-2 text-text-secondary hover:text-text-primary">
                            <i className="fa-solid fa-chevron-left"></i>
                        </button>
                        <div className="text-center">
                            <p className="font-bold text-text-primary">
                                {monthName.charAt(0).toUpperCase() + monthName.slice(1)} {year}
                            </p>
                        </div>
                        <button onClick={handleNextMonth} className="p-2 text-text-secondary hover:text-text-primary">
                            <i className="fa-solid fa-chevron-right"></i>
                        </button>
                    </div>

                    <div className="bg-primary-dark rounded-xl w-full p-3 text-center">
                        <p className="text-xs text-text-secondary">Gasto total em {monthName}</p>
                        <p className="text-2xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-accent-start to-accent-end">
                            {formatCentsToBRL(monthlyTotal)}
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-7 gap-y-1 text-center text-sm text-text-secondary mb-2">
                    {WEEK_DAYS.map((day, i) => <div key={i}>{day}</div>)}
                </div>
                <div className="grid grid-cols-7 gap-1">
                    {calendarDays.map((day) => (
                        day.empty ? <div key={day.key}></div> : (
                            <button
                                key={day.key}
                                onClick={() => handleDayClick(day.key)}
                                disabled={!day.hasSessions}
                                className={`w-full aspect-square flex items-center justify-center rounded-2xl transition-colors
                                    ${day.hasSessions
                                        ? 'bg-accent-end/10 text-accent-start font-bold hover:bg-accent-end/20'
                                        : 'text-text-primary'
                                    }`
                                }
                            >
                                {day.day}
                            </button>
                        )
                    ))}
                </div>
            </div>
             {sessions.length === 0 && (
                    <div className="absolute bottom-10 left-0 right-0 flex flex-col items-center justify-center text-center text-text-secondary p-4 pointer-events-none">
                        <i className="fa-solid fa-receipt text-4xl mb-3 opacity-50"></i>
                        <p className="font-semibold">Nenhuma compra finalizada</p>
                        <p className="text-sm">Seu histórico de compras aparecerá aqui.</p>
                    </div>
                )}
        </motion.div>
    );
};

const HistoryScreen: React.FC<HistoryScreenProps> = ({ onBack }) => {
    const [sessions, setSessions] = useState<Session[]>([]);
    const [allItems, setAllItems] = useState<SessionItem[]>([]);
    const [selectedDateString, setSelectedDateString] = useState<string | null>(null);
    const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);

    // 🔥 carrega compras do backend quando abre a tela
    useEffect(() => {
        async function load() {
            try {
                const user = authService.getSession();
                if (!user?.email) return;

                const res = await purchaseService.listByEmail(user.email);
                if (!res || !Array.isArray(res.purchases)) return;

                const { sessions: s, items } = adaptBackendPurchases(res.purchases);
                setSessions(s);
                setAllItems(items);
            } catch (err) {
                console.error('Erro ao carregar histórico de compras:', err);
            }
        }
        load();
    }, []);

    const selectedSession = useMemo(() => {
        if (!selectedSessionId) return null;
        return sessions.find(s => s.id === selectedSessionId) || null;
    }, [selectedSessionId, sessions]);

    const selectedSessionItems = useMemo(() => {
        if (!selectedSessionId) return [];
        return allItems.filter(i => i.sessionId === selectedSessionId);
    }, [selectedSessionId, allItems]);
    
    const selectedDaySessions = useMemo(() => {
        if (!selectedDateString) return [];
        return sessions
          .filter(s => getLocalDayKey(s.dateIso) === selectedDateString) // Use match exact day key
          .sort((a,b) => new Date(a.dateIso).getTime() - new Date(b.dateIso).getTime());
    }, [selectedDateString, sessions]);

    return (
        <div className="h-full max-w-md mx-auto bg-primary-dark font-sans overflow-hidden relative">
            <AnimatePresence mode="wait">
                {selectedSession ? (
                    <SessionDetailView
                        key={selectedSession.id}
                        session={selectedSession}
                        items={selectedSessionItems}
                        onBack={() => {
                            const dayKey = getLocalDayKey(selectedSession.dateIso);
                            const sessionsOnDay = sessions.filter(s => getLocalDayKey(s.dateIso) === dayKey);
                            if (sessionsOnDay.length > 1) {
                                setSelectedSessionId(null);
                            } else {
                                setSelectedSessionId(null);
                                setSelectedDateString(null);
                            }
                        }}
                    />
                ) : selectedDateString ? (
                    <DaySessionListView
                        key={selectedDateString}
                        dateString={selectedDateString}
                        sessions={selectedDaySessions}
                        allItems={allItems}
                        onBack={() => setSelectedDateString(null)}
                        onSelectSession={setSelectedSessionId}
                    />
                ) : (
                    <CalendarView
                        key="calendar-view"
                        sessions={sessions}
                        onBack={onBack}
                        onSelectDate={setSelectedDateString}
                        onSelectSession={setSelectedSessionId}
                    />
                )}
            </AnimatePresence>
        </div>
    );
};

export default HistoryScreen;