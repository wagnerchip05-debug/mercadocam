import React, { useMemo, useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Session, SessionItem } from '../types';
import { formatCentsToBRL } from '../utils/currency';
import { SegmentedControl } from '../components/SegmentedControl';
import { CATEGORY_RULES } from '../services/categoryService';
import { authService } from '../services/authService';
import purchaseService from '../services/purchaseService';

interface AnalyticsDashboardScreenProps {
  onBack: () => void;
}

type ActiveTab = 'Por Mês' | 'Por Dia' | 'Por Produto' | 'Por Seção';

// 🔁 Adapter: transforma compras do backend em Session / SessionItem
function adaptBackendPurchases(backendPurchases: any[]): { sessions: Session[]; items: SessionItem[] } {
  let sessionIdCounter = 1;
  let itemIdCounter = 1;

  const sessionsAdapted: Session[] = [];
  const itemsAdapted: SessionItem[] = [];

  backendPurchases.forEach((p: any) => {
    const sessionId = sessionIdCounter++;
    const createdAt: string =
      p.createdAt ||
      p.created_at ||
      p.date ||
      new Date().toISOString();

    const total = typeof p.total === 'number' ? p.total : 0;

    sessionsAdapted.push({
      id: sessionId,
      dateIso: createdAt,
      totalCents: Math.round(total * 100),
    } as Session);

    if (!Array.isArray(p.items)) return;

    p.items.forEach((it: any, index: number) => {
      const subtotal =
        typeof it.subtotal === 'number'
          ? it.subtotal
          : typeof it.subtotalCents === 'number'
          ? it.subtotalCents / 100
          : typeof it.total === 'number'
          ? it.total
          : 0;

      const unitPrice =
        typeof it.unitPrice === 'number'
          ? it.unitPrice
          : typeof it.unitPriceCents === 'number'
          ? it.unitPriceCents / 100
          : subtotal && it.quantity
          ? subtotal / it.quantity
          : subtotal;

      const familyId =
        it.familyId ||
        it.family_id ||
        it.family ||
        null;

      // 👇 AGORA É DIRETO DO BACKEND
      const categoryId: string =
        it.categoryId ||
        it.category_id ||
        (typeof it.category === 'string' ? it.category : 'outros');

      itemsAdapted.push({
        id: itemIdCounter++,
        sessionId,
        name: it.name || it.familyDisplayName || 'Item',
        qty: it.quantity ?? it.qty ?? 1,
        subtotalCents: Math.round(subtotal * 100),
        unitPriceCents: Math.round(unitPrice * 100),
        pricingMode: it.pricingMode || 'per_unit',
        volume_ml: it.volume_ml ?? null,
        categoryId,
        familyId,
        familyDisplayName: it.familyDisplayName ?? it.name ?? 'Item',
        isEstimate: false,
        estimatedFromUnits: null,
      } as any as SessionItem);
    });
  });

  return { sessions: sessionsAdapted, items: itemsAdapted };
}

const CustomSelect: React.FC<{
  value: string | number;
  onChange: (value: any) => void;
  options: { value: any; label: string }[];
  labelPrefix?: string;
}> = ({ value, onChange, options }) => (
  <div className="relative inline-block text-left">
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="appearance-none bg-surface-dark/50 text-text-primary font-semibold py-2 pl-3 pr-8 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent-start"
    >
      {options.map(opt => (
        <option
          className="bg-primary-dark text-text-primary"
          key={opt.value}
          value={opt.value}
        >
          {opt.label}
        </option>
      ))}
    </select>
    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-text-secondary">
      <i className="fa-solid fa-chevron-down text-xs"></i>
    </div>
  </div>
);

const MonthlyChart: React.FC<{ sessions: Session[], year: number }> = ({ sessions, year }) => {
  const dataByMonth = useMemo(() => {
    const months = Array.from({ length: 12 }, (_, i) => ({
      month: i,
      name: new Date(year, i)
        .toLocaleDateString('pt-BR', { month: 'short' })
        .replace('.', ''),
      total: 0
    }));

    sessions.forEach(session => {
      const sessionDate = new Date(session.dateIso);
      if (sessionDate.getFullYear() === year) {
        const monthIndex = sessionDate.getMonth();
        months[monthIndex].total += session.totalCents;
      }
    });
    return months;
  }, [sessions, year]);

  const maxSpending = useMemo(
    () => Math.max(...dataByMonth.map(m => m.total), 1),
    [dataByMonth]
  );

  const { highestMonth } = useMemo(() => {
    const spendingMonths = dataByMonth.filter(m => m.total > 0);
    if (spendingMonths.length === 0) return { highestMonth: null as any };
    const highest = spendingMonths.reduce(
      (max, month) => (month.total > max.total ? month : max),
      spendingMonths[0]
    );
    return { highestMonth: highest };
  }, [dataByMonth]);

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="bg-surface-dark p-4 rounded-2xl">
        <div className="flex justify-between items-end h-64 space-x-2 pt-24">
          {dataByMonth.map((month, index) => {
            const hasData = month.total > 0;
            const barHeight = `${(month.total / maxSpending) * 100}%`;
            
            return (
              <div
                key={month.month}
                className="flex-1 flex flex-col justify-end items-center h-full"
                title={`${month.name}: ${formatCentsToBRL(month.total)}`}
              >
                <motion.div
                  className={`w-full rounded-t-md relative ${hasData ? 'bg-gradient-to-t from-accent-start to-accent-end' : 'bg-primary-dark/80'}`}
                  style={{ minHeight: '2px' }}
                  initial={{ height: '0%' }}
                  animate={{ height: barHeight }}
                  transition={{ duration: 0.5, delay: index * 0.03, ease: 'easeOut' }}
                >
                  {hasData && (
                    <motion.div
                      className="absolute left-1/2 z-10"
                      style={{ bottom: '100%' }}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.5 + index * 0.03 }}
                    >
                      <span 
                        className="block text-[10px] sm:text-xs font-bold text-white whitespace-nowrap drop-shadow-md"
                        style={{ 
                          transformOrigin: 'bottom left',
                          transform: 'rotate(-90deg) translate(10px, 50%)' 
                        }}
                      >
                        {formatCentsToBRL(month.total)}
                      </span>
                    </motion.div>
                  )}
                </motion.div>
                <span className="text-xs text-text-secondary mt-1 capitalize">
                  {month.name}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      {highestMonth && (
        <p className="text-sm text-text-secondary text-center mt-4">
          Em {year}, seu maior gasto foi em{' '}
          <span className="font-bold text-text-primary capitalize">
            {highestMonth.name} ({formatCentsToBRL(highestMonth.total)})
          </span>.
        </p>
      )}
    </motion.div>
  );
};

const DailyChart: React.FC<{ sessions: Session[], year: number, month: number }> = ({ sessions, year, month }) => {
  const dataByDay = useMemo(() => {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const days = Array.from({ length: daysInMonth }, (_, i) => ({
      day: i + 1,
      total: 0
    }));

    sessions.forEach(session => {
      const sessionDate = new Date(session.dateIso);
      if (sessionDate.getFullYear() === year && sessionDate.getMonth() === month) {
        const dayIndex = sessionDate.getDate() - 1;
        days[dayIndex].total += session.totalCents;
      }
    });
    return days;
  }, [sessions, year, month]);

  const maxSpending = useMemo(
    () => Math.max(...dataByDay.map(d => d.total), 1),
    [dataByDay]
  );

  const dayWithHighestSpending = useMemo(() => {
    if (dataByDay.every(d => d.total === 0)) return null;
    return dataByDay.reduce(
      (max, day) => (day.total > max.total ? day : max),
      dataByDay[0]
    );
  }, [dataByDay]);

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="bg-surface-dark p-4 rounded-2xl">
        <div className="overflow-x-auto pb-2 -mx-4 px-4 min-h-[350px]">
          <div
            className="flex items-end h-72 space-x-1 pt-32"
            style={{ minWidth: `${dataByDay.length * 1.5}rem` }}
          >
            {dataByDay.map((day, index) => {
              const barHeight = `${(day.total / maxSpending) * 100}%`;
              const hasData = day.total > 0;

              return (
                <div
                  key={day.day}
                  className="w-4 flex-shrink-0 flex flex-col justify-end items-center h-full"
                  title={`Dia ${day.day}: ${formatCentsToBRL(day.total)}`}
                >
                  <motion.div
                    className={`w-full rounded-t-md relative ${hasData ? 'bg-gradient-to-t from-accent-start to-accent-end' : 'bg-primary-dark/80'}`}
                    style={{ minHeight: '2px' }}
                    initial={{ height: '0%' }}
                    animate={{ height: barHeight }}
                    transition={{ duration: 0.5, delay: index * 0.02, ease: 'easeOut' }}
                  >
                    {hasData && (
                      <motion.div
                        className="absolute left-1/2 z-10"
                        style={{ bottom: '100%' }}
                        initial={{ opacity: 0, y: 0 }}
                        animate={{ opacity: 1, y: -5 }}
                        transition={{ delay: 0.5 + index * 0.02 }}
                      >
                        <span className="block text-[10px] font-bold text-white whitespace-nowrap bg-primary-dark/80 px-1 rounded"
                              style={{ 
                                transformOrigin: 'bottom left',
                                transform: 'rotate(-90deg) translate(10px, 50%)' 
                              }}>
                          {formatCentsToBRL(day.total)}
                        </span>
                      </motion.div>
                    )}
                  </motion.div>
                  <span
                    className={`text-[10px] mt-1 pt-1 ${
                      hasData ? 'font-bold text-text-primary' : 'text-text-secondary'
                    }`}
                  >
                    {day.day}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        <div
          className="mt-4 relative h-2 bg-primary-dark/80 rounded-full overflow-hidden mx-auto"
          style={{ width: '90%' }}
        >
          <div className="absolute top-0 left-0 h-full w-1/2 bg-text-secondary/30 rounded-full" />
        </div>
      </div>
      {dayWithHighestSpending && (
        <p className="text-sm text-text-secondary text-center mt-4">
          Neste mês, o dia com maior gasto foi{' '}
          <span className="font-bold text-text-primary">
            {dayWithHighestSpending.day}/{month + 1} ({formatCentsToBRL(dayWithHighestSpending.total)})
          </span>.
        </p>
      )}
    </motion.div>
  );
};

const ProductChart: React.FC<{ sessions: Session[]; allItems: SessionItem[] }> = ({ sessions, allItems }) => {
  const productData = useMemo(() => {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const recentSessionIds = new Set(
      sessions
        .filter(s => new Date(s.dateIso) >= thirtyDaysAgo)
        .map(s => s.id)
    );
    const recentItems = allItems.filter(item => recentSessionIds.has(item.sessionId));

    const spending: { [name: string]: number } = {};
    recentItems.forEach(item => {
      spending[item.name] = (spending[item.name] || 0) + item.subtotalCents;
    });

    const sorted = Object.entries(spending).sort(([, a], [, b]) => b - a);

    if (sorted.length === 0)
      return { topProducts: [] as [string, number][], maxSpending: 0, summaryProducts: [] as string[] };

    const topProducts = sorted.slice(0, 7);
    const maxSpending = topProducts[0][1];

    return {
      topProducts,
      maxSpending,
      summaryProducts: sorted.slice(0, 3).map(p => p[0]),
    };
  }, [allItems, sessions]);

  if (productData.topProducts.length === 0) {
    return (
      <p className="text-center text-text-secondary py-8">
        Sem dados de produtos nos últimos 30 dias.
      </p>
    );
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="bg-surface-dark p-4 rounded-2xl">
        <div className="space-y-4">
          {productData.topProducts.map(([name, total], index) => (
            <div key={name}>
              <div className="flex justify-between items-center text-sm mb-1">
                <span className="font-semibold text-text-primary truncate pr-2">
                  {name}
                </span>
                <span className="font-mono text-text-secondary">
                  {formatCentsToBRL(total)}
                </span>
              </div>
              <div className="w-full bg-primary-dark/80 rounded-full h-2.5">
                <motion.div
                  className="bg-gradient-to-r from-accent-start to-accent-end rounded-full h-2.5"
                  initial={{ width: '0%' }}
                  animate={{ width: `${(total / productData.maxSpending) * 100}%` }}
                  transition={{ duration: 0.5, delay: index * 0.1, ease: 'easeOut' }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
      {productData.summaryProducts.length > 0 && (
        <p className="text-sm text-text-secondary text-center mt-4">
          Nos últimos 30 dias, os produtos que mais pesaram na sua lista foram:{' '}
          <span className="font-bold text-text-primary">
            {productData.summaryProducts.join(', ')}
          </span>.
        </p>
      )}
    </motion.div>
  );
};

const CategoryChart: React.FC<{
  sessions: Session[];
  allItems: SessionItem[];
  onSliceClick: (categoryName: string, items: SessionItem[]) => void;
}> = ({ sessions, allItems, onSliceClick }) => {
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

  const { pieSlices, legend, summaryCategories, itemsByCategory } = useMemo(() => {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const recentSessionIds = new Set(
      sessions
        .filter(s => new Date(s.dateIso) >= thirtyDaysAgo)
        .map(s => s.id)
    );
    const recentItems = allItems.filter(item => recentSessionIds.has(item.sessionId));

    if (recentItems.length === 0) {
      return {
        pieSlices: [] as any[],
        legend: [] as any[],
        summaryCategories: [] as string[],
        itemsByCategory: {} as Record<string, SessionItem[]>,
      };
    }

    const itemsByCat: { [id: string]: SessionItem[] } = {};
    recentItems.forEach(item => {
      const categoryId =
        (item as any).categoryId ||
        (item as any).category_id ||
        'outros';

      if (!itemsByCat[categoryId]) itemsByCat[categoryId] = [];
      itemsByCat[categoryId].push(item);
    });

    const spending = Object.entries(itemsByCat)
      .map(([id, items]) => ({
        id,
        total: items.reduce((sum, item) => sum + item.subtotalCents, 0),
      }))
      .sort((a, b) => b.total - a.total);

    const totalSpent = spending.reduce((sum, { total }) => sum + total, 0);
    if (totalSpent === 0) {
      return {
        pieSlices: [],
        legend: [],
        summaryCategories: [],
        itemsByCategory: {},
      };
    }

    const categoryDetails = spending.map(({ id, total }) => {
      const rule =
        CATEGORY_RULES.find(r => r.id === id) ||
        CATEGORY_RULES.find(r => r.id === 'outros')!;
      return {
        id,
        total,
        name: rule.name,
        icon: rule.icon,
      };
    });

    let accumulatedPercentage = 0;
    const slices = categoryDetails.map(cat => {
      const percentage = (cat.total / totalSpent) * 100;
      const item = {
        id: cat.id,
        name: cat.name,
        percentage,
        offset: accumulatedPercentage,
        color: CATEGORY_COLORS[cat.id] || '#9CA3AF',
      };
      accumulatedPercentage += percentage;
      return item;
    });

    return {
      pieSlices: slices,
      legend: categoryDetails.map(cat => ({
        ...cat,
        percentage: (cat.total / totalSpent) * 100,
        color: CATEGORY_COLORS[cat.id] || '#9CA3AF',
      })),
      summaryCategories: categoryDetails.slice(0, 3).map(c => c.name),
      itemsByCategory: itemsByCat,
    };
  }, [allItems, sessions]);

  const handleSliceClick = (id: string, name: string) => {
    const items = itemsByCategory[id] || [];
    onSliceClick(name, items);
  };

  if (!pieSlices || pieSlices.length === 0) {
    return (
      <p className="text-center text-text-secondary py-8">
        Sem dados de seções nos últimos 30 dias.
      </p>
    );
  }

  // Configuração para o SVG Pie Chart
  const radius = 25; // Raio do círculo
  const circumference = 2 * Math.PI * radius; // C = 2 * pi * r

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="bg-surface-dark p-4 rounded-2xl flex flex-col sm:flex-row items-center gap-6">
        {/* Animated SVG Pie Chart */}
        <div className="relative w-48 h-48 flex-shrink-0">
            <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                {pieSlices.map((slice: any, i: number) => {
                    const strokeDasharray = `${(slice.percentage / 100) * circumference} ${circumference}`;
                    const rotate = (slice.offset / 100) * 360;
                    
                    return (
                        <motion.circle
                            key={slice.id}
                            cx="50" 
                            cy="50" 
                            r={radius}
                            fill="transparent"
                            stroke={slice.color}
                            strokeWidth="50" /* Largura do traço = 2*raio para preencher */
                            initial={{ strokeDasharray: `0 ${circumference}`, rotate }} 
                            animate={{ strokeDasharray, rotate }}
                            transition={{ duration: 0.8, delay: i * 0.1, ease: "easeOut" }}
                            onClick={() => handleSliceClick(slice.id, slice.name)}
                            whileHover={{ scale: 1.05 }}
                            style={{ transformOrigin: "center" }}
                            className="cursor-pointer hover:opacity-90 outline-none"
                        />
                    );
                })}
            </svg>
            {/* Opcional: Adicionar um círculo central para efeito Donut se desejar, mas mantendo Pie Chart sólido por enquanto */}
        </div>

        <div className="flex-1 space-y-2 w-full">
          {legend.map((item: any) => (
            <button
              key={item.name}
              onClick={() => handleSliceClick(item.id, item.name)}
              className="flex items-center text-sm w-full text-left hover:bg-primary-dark/50 p-1.5 rounded-lg transition-colors group"
            >
              <span
                className="w-3 h-3 rounded-full mr-3 shrink-0"
                style={{ backgroundColor: item.color }}
              />
              <div className="w-6 text-center mr-2 shrink-0">
                 <i className={`${item.icon} text-text-secondary group-hover:text-text-primary transition-colors`} />
              </div>
              <span className="flex-1 text-text-primary truncate">{item.name}</span>
              <span className="font-bold text-text-secondary">
                {item.percentage.toFixed(1)}%
              </span>
            </button>
          ))}
        </div>
      </div>
      {summaryCategories.length > 0 && (
        <p className="text-sm text-text-secondary text-center mt-4">
          Nos últimos 30 dias, as seções que mais pesaram na sua lista foram:{' '}
          <span className="font-bold text-text-primary">
            {summaryCategories.join(', ')}
          </span>
          .
        </p>
      )}
    </motion.div>
  );
};

const DetailModal: React.FC<{
  data: { title: string; items: SessionItem[] };
  onClose: () => void;
}> = ({ data, onClose }) => {
  const sortedItems = useMemo(
    () => [...data.items].sort((a, b) => b.subtotalCents - a.subtotalCents),
    [data.items]
  );

  const total = useMemo(
    () => sortedItems.reduce((sum, item) => sum + item.subtotalCents, 0),
    [sortedItems]
  );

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
        className="bg-surface-dark rounded-3xl p-6 w-full max-w-sm shadow-2xl border border-white/10 max-h-[80vh] flex flex-col"
      >
        <h2 className="text-xl font-bold text-center mb-4 shrink-0">
          Itens em "{data.title}"
        </h2>

        <div className="flex-grow overflow-y-auto space-y-2 -mr-3 pr-3">
          {sortedItems.map(item => (
            <div
              key={item.id}
              className="flex justify-between items-center bg-primary-dark/50 p-2 rounded-lg"
            >
              <span className="text-sm text-text-primary truncate pr-2">
                {item.name}
              </span>
              <span className="font-mono text-sm text-text-secondary">
                {formatCentsToBRL(item.subtotalCents)}
              </span>
            </div>
          ))}
        </div>

        <div className="flex justify-between items-center mt-4 pt-4 border-t border-white/10 shrink-0">
          <span className="font-bold text-text-primary">Total na Seção</span>
          <span className="font-bold text-lg text-accent-start">
            {formatCentsToBRL(total)}
          </span>
        </div>
      </motion.div>
    </motion.div>
  );
};

const AnalyticsDashboardScreen: React.FC<AnalyticsDashboardScreenProps> = ({ onBack }) => {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [allItems, setAllItems] = useState<SessionItem[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>('Por Dia');
  const [loading, setLoading] = useState(true);

  const today = new Date();

  const availableYears = useMemo(() => {
    if (sessions.length === 0) return [today.getFullYear()];
    const years = new Set(sessions.map(s => new Date(s.dateIso).getFullYear()));
    return Array.from(years).sort((a: number, b: number) => b - a);
  }, [sessions, today]);

  const [selectedYear, setSelectedYear] = useState(availableYears[0]);
  const [selectedMonth, setSelectedMonth] = useState(today.getMonth());
  const [detailViewData, setDetailViewData] = useState<{ title: string; items: SessionItem[] } | null>(null);

  // Carrega dados do backend
  useEffect(() => {
    async function load() {
      try {
        const user = authService.getSession();
        if (!user?.email) {
          setLoading(false);
          return;
        }

        const res = await purchaseService.listByEmail(user.email);
        if (!res || !Array.isArray(res.purchases)) {
          setLoading(false);
          return;
        }

        const { sessions: s, items } = adaptBackendPurchases(res.purchases);
        setSessions(s);
        setAllItems(items);
      } catch (e) {
        console.error('Erro ao carregar dados do painel:', e);
      } finally {
        setLoading(false);
      }
    }

    load();
  }, []);

  const monthsForSelector = useMemo(() => {
    return Array.from({ length: 12 }, (_, i) => ({
      value: i,
      label: new Date(selectedYear, i).toLocaleDateString('pt-BR', { month: 'long' }),
    }));
  }, [selectedYear]);

  const yearOptions = availableYears.map(y => ({ value: y, label: String(y) }));

  const handleShowCategoryDetails = (categoryName: string, items: SessionItem[]) => {
    setDetailViewData({ title: categoryName, items });
  };

  const renderContent = () => {
    switch (activeTab) {
      case 'Por Mês':
        return <MonthlyChart sessions={sessions} year={selectedYear} />;
      case 'Por Dia':
        return (
          <div className="space-y-4">
            <div className="text-center">
              <CustomSelect
                value={selectedMonth}
                onChange={(val) => setSelectedMonth(parseInt(val))}
                options={monthsForSelector}
              />
            </div>
            <DailyChart sessions={sessions} year={selectedYear} month={selectedMonth} />
          </div>
        );
      case 'Por Produto':
        return <ProductChart sessions={sessions} allItems={allItems} />;
      case 'Por Seção':
        return (
          <CategoryChart
            sessions={sessions}
            allItems={allItems}
            onSliceClick={handleShowCategoryDetails}
          />
        );
      default:
        return null;
    }
  };

  // Loading bonito
  if (loading) {
    return (
      <div className="h-full flex flex-col max-w-md mx-auto bg-primary-dark">
        <header className="flex items-center p-4 shrink-0">
          <button
            onClick={onBack}
            className="p-2 -ml-2 text-text-secondary hover:text-text-primary"
          >
            <i className="fa-solid fa-arrow-left text-2xl" />
          </button>
          <div className="mx-auto text-center">
            <div className="h-4 w-40 bg-surface-dark/60 rounded-full animate-pulse mb-2" />
            <div className="h-3 w-56 bg-surface-dark/40 rounded-full animate-pulse" />
          </div>
          <div className="w-8" />
        </header>

        <div className="px-4 pb-4 space-y-4">
          <div className="flex justify-center">
            <div className="h-9 w-24 bg-surface-dark/60 rounded-lg animate-pulse" />
          </div>
          <div className="flex justify-center space-x-2">
            <div className="h-9 flex-1 bg-surface-dark/60 rounded-full animate-pulse" />
            <div className="h-9 flex-1 bg-surface-dark/40 rounded-full animate-pulse" />
            <div className="h-9 flex-1 bg-surface-dark/30 rounded-full animate-pulse" />
            <div className="h-9 flex-1 bg-surface-dark/20 rounded-full animate-pulse" />
          </div>
        </div>

        <div className="flex-grow px-4 pb-4 space-y-3">
          <div className="h-48 w-full bg-surface-dark/60 rounded-2xl animate-pulse" />
          <div className="h-24 w-full bg-surface-dark/40 rounded-2xl animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col max-w-md mx-auto">
      <header className="flex items-center p-4 shrink-0">
        <button
          onClick={onBack}
          className="p-2 -ml-2 text-text-secondary hover:text-text-primary"
        >
          <i className="fa-solid fa-arrow-left text-2xl"></i>
        </button>
        <h1 className="text-xl font-bold mx-auto text-text-primary text-center flex items-center justify-center gap-2">
          <i className="fa-solid fa-chart-line text-accent-start"></i>
          Painel de Gráficos
        </h1>
        <div className="w-8"></div>
      </header>

      <div className="px-4 pb-4 space-y-4">
        <div className="flex justify-center">
          <CustomSelect
            labelPrefix="Ano: "
            value={selectedYear}
            onChange={(val) => setSelectedYear(parseInt(val))}
            options={yearOptions}
          />
        </div>
        <SegmentedControl<ActiveTab>
          options={['Por Mês', 'Por Dia', 'Por Produto', 'Por Seção']}
          selected={activeTab}
          onSelect={setActiveTab}
        />
      </div>

      <div className="flex-grow overflow-y-auto px-4 pb-4">
        {sessions.length > 0 ? (
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ y: 10, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -10, opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              {renderContent()}
            </motion.div>
          </AnimatePresence>
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-center text-text-secondary p-4">
            <i className="fa-solid fa-chart-pie text-4xl mb-3"></i>
            <p className="font-semibold">Sem dados para analisar</p>
            <p className="text-sm">
              Finalize uma compra para ver seus insights de gastos aqui.
            </p>
          </div>
        )}
      </div>
      <AnimatePresence>
        {detailViewData && (
          <DetailModal
            data={detailViewData}
            onClose={() => setDetailViewData(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

export default AnalyticsDashboardScreen;