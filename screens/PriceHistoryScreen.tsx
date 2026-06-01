import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { PriceHistoryItem } from '../types';
import { formatCentsToBRL } from '../utils/currency';
import { authService } from '../services/authService';
import purchaseService from '../services/purchaseService';

interface PriceHistoryScreenProps {
  onBack: () => void;
}

type Period = 30 | 90 | 365;

type PriceStats = {
  minPriceCents: number | null;
  maxPriceCents: number | null;
  averagePriceCents: number | null;
  lastPrice: PriceHistoryItem | null;
};

type GroupedProductData = {
  stats: PriceStats;
  items: PriceHistoryItem[];
  displayName: string;
};

// ---------- helpers puros (sem hooks) ----------

function computePriceStats(items: PriceHistoryItem[]): PriceStats {
  if (!items.length) {
    return {
      minPriceCents: null,
      maxPriceCents: null,
      averagePriceCents: null,
      lastPrice: null,
    };
  }

  const sorted = [...items].sort(
    (a, b) => new Date(a.dateTime).getTime() - new Date(b.dateTime).getTime(),
  );
  const prices = sorted.map(i => i.unitPriceCents);

  const minPriceCents = Math.min(...prices);
  const maxPriceCents = Math.max(...prices);
  const averagePriceCents = Math.round(
    prices.reduce((sum, p) => sum + p, 0) / prices.length,
  );
  const lastPrice = sorted[sorted.length - 1];

  return {
    minPriceCents,
    maxPriceCents,
    averagePriceCents,
    lastPrice,
  };
}

const PeriodButton: React.FC<{
  label: string;
  value: Period;
  current: Period;
  onClick: (p: Period) => void;
}> = ({ label, value, current, onClick }) => (
  <button
    onClick={() => onClick(value)}
    className={`px-3 py-1 text-sm font-semibold rounded-full transition-colors ${
      current === value
        ? 'bg-accent-start text-primary-dark'
        : 'bg-primary-dark/50 text-text-secondary hover:bg-white/10'
    }`}
  >
    {label}
  </button>
);

const ProductPriceLineChart: React.FC<{ items: PriceHistoryItem[] }> = ({ items }) => {
  const sortedItems = useMemo(
    () =>
      [...items].sort(
        (a, b) => new Date(a.dateTime).getTime() - new Date(b.dateTime).getTime(),
      ),
    [items],
  );

  const { points, minPrice, maxPrice, labels, areaPoints } = useMemo(() => {
    if (sortedItems.length < 2)
      return { points: '', minPrice: 0, maxPrice: 0, labels: [] as string[], areaPoints: '' };

    const prices = sortedItems.map(i => i.unitPriceCents);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const priceRange = Math.max(1, max - min);

    const width = 300;
    const height = 100;
    const xPadding = 35;
    const yPadding = 15;
    const drawableWidth = width - 2 * xPadding;
    const drawableHeight = height - 2 * yPadding;

    const pts = sortedItems
      .map((item, index) => {
        const x = xPadding + (index / (sortedItems.length - 1)) * drawableWidth;
        const y =
          yPadding +
          (drawableHeight -
            ((item.unitPriceCents - min) / priceRange) * drawableHeight);
        return `${x.toFixed(2)},${y.toFixed(2)}`;
      })
      .join(' ');

    const dateLabels = [
      new Date(sortedItems[0].dateTime).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
      }),
      new Date(sortedItems[sortedItems.length - 1].dateTime).toLocaleDateString(
        'pt-BR',
        { day: '2-digit', month: '2-digit' },
      ),
    ];

    const area = `${xPadding},${height - yPadding} ${pts} ${
      width - xPadding
    },${height - yPadding}`;

    return {
      points: pts,
      minPrice: min,
      maxPrice: max,
      labels: dateLabels,
      areaPoints: area,
    };
  }, [sortedItems]);

  if (sortedItems.length < 2) {
    return (
      <div className="h-[150px] flex items-center justify-center text-center text-sm text-text-secondary bg-primary-dark/50 rounded-2xl">
        <p>É necessário pelo menos dois registros de preço para exibir o gráfico.</p>
      </div>
    );
  }

  return (
    <div className="relative">
      <div className="absolute top-0 right-0 text-xs text-text-secondary z-10">
        {formatCentsToBRL(maxPrice)}
      </div>
      <div className="absolute bottom-4 left-0 text-xs text-text-secondary z-10">
        {formatCentsToBRL(minPrice)}
      </div>
      <svg viewBox="0 0 300 100" className="w-full h-auto" preserveAspectRatio="none">
        <defs>
          <linearGradient id="priceHistoryGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00E5FF" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#00E5FF" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon points={areaPoints} fill="url(#priceHistoryGradient)" />
        <polyline
          fill="none"
          stroke="#00E5FF"
          strokeWidth="2"
          points={points}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <div className="flex justify-between text-xs text-text-secondary mt-1">
        <span>{labels[0]}</span>
        <span>{labels[1]}</span>
      </div>
    </div>
  );
};

const ProductDetailView: React.FC<{
  productName: string;
  items: PriceHistoryItem[];
  onBack: () => void;
}> = ({ productName, items, onBack }) => {
  const sortedItems = useMemo(
    () =>
      [...items].sort(
        (a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime(),
      ),
    [items],
  );

  const { minPrice, maxPrice } = useMemo(() => {
    const prices = sortedItems.map(i => i.unitPriceCents);
    return {
      minPrice: Math.min(...prices),
      maxPrice: Math.max(...prices),
    };
  }, [sortedItems]);

  const itemsByMonth = useMemo(() => {
    const grouped: { [key: string]: PriceHistoryItem[] } = {};
    sortedItems.forEach(item => {
      const monthKey = new Date(item.dateTime).toLocaleDateString('pt-BR', {
        month: 'long',
        year: 'numeric',
      });
      if (!grouped[monthKey]) grouped[monthKey] = [];
      grouped[monthKey].push(item);
    });
    return grouped;
  }, [sortedItems]);

  return (
    <div className="absolute inset-0 bg-primary-dark flex flex-col">
      <header className="flex items-center p-4 shrink-0">
        <button
          onClick={onBack}
          className="p-2 -ml-2 text-text-secondary hover:text-text-primary"
        >
          <i className="fa-solid fa-arrow-left text-2xl"></i>
        </button>
        <h1 className="text-xl font-bold mx-auto text-text-primary text-center truncate px-4">
          {productName}
        </h1>
        <div className="w-8"></div>
      </header>

      <div className="flex-grow overflow-y-auto px-4 pb-4 space-y-4">
        <div className="bg-surface-dark p-4 rounded-2xl">
          <h2 className="text-sm font-bold text-text-secondary mb-2">
            Histórico de Preços
          </h2>
          <ProductPriceLineChart items={items} />
        </div>

        <div className="bg-surface-dark p-4 rounded-2xl">
          {Object.keys(itemsByMonth).map((month, monthIndex) => {
            const monthItems = itemsByMonth[month];
            return (
              <div key={month} className={monthIndex > 0 ? 'mt-4' : ''}>
                <h3 className="font-bold text-text-primary capitalize mb-2">
                  {month}
                </h3>
                <div className="relative pl-4 border-l-2 border-surface-dark">
                  {monthItems.map(item => {
                    const idx = sortedItems.indexOf(item);
                    const prevItem = sortedItems[idx + 1];
                    const change = prevItem
                      ? item.unitPriceCents - prevItem.unitPriceCents
                      : 0;
                    const percentageChange = prevItem
                      ? (change / prevItem.unitPriceCents) * 100
                      : 0;
                    const isMin = item.unitPriceCents === minPrice;
                    const isMax = item.unitPriceCents === maxPrice;

                    return (
                      <div key={item.dateTime} className="relative pb-4 last:pb-0">
                        <div className="absolute -left-[9px] top-1 w-4 h-4 rounded-full bg-primary-dark border-2 border-accent-start"></div>
                        <div className="ml-4 space-y-1">
                          <p className="font-bold text-text-primary">
                            {new Date(item.dateTime).toLocaleDateString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                            })}
                            <span className="font-bold ml-2">
                              {formatCentsToBRL(item.unitPriceCents)}
                            </span>
                          </p>

                          {change !== 0 && (
                            <p
                              className={`text-sm font-semibold ${
                                change > 0 ? 'text-red-400' : 'text-green-400'
                              }`}
                            >
                              {change > 0 ? '▲' : '▼'}{' '}
                              {formatCentsToBRL(Math.abs(change))} (
                              {percentageChange
                                .toFixed(1)
                                .replace('.', ',')}
                              %)
                            </p>
                          )}

                          <div className="flex flex-wrap gap-2">
                            {isMin && (
                              <span className="text-xs font-semibold bg-green-900/50 text-green-300 px-2 py-0.5 rounded-full">
                                Menor Preço
                              </span>
                            )}
                            {isMax && (
                              <span className="text-xs font-semibold bg-red-900/50 text-red-300 px-2 py-0.5 rounded-full">
                                Maior Preço
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

// -------------- componente principal --------------

const PriceHistoryScreen: React.FC<PriceHistoryScreenProps> = ({ onBack }) => {
  const [priceHistory, setPriceHistory] = useState<PriceHistoryItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [period, setPeriod] = useState<Period>(30);
  const [selectedProduct, setSelectedProduct] = useState<{
    name: string;
    items: PriceHistoryItem[];
  } | null>(null);
  const [loading, setLoading] = useState(true);

  // carrega do backend uma única vez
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

        const items: PriceHistoryItem[] = [];

        res.purchases.forEach((p: any) => {
          const createdAt: string =
            p.createdAt || p.created_at || p.date || new Date().toISOString();
          
          const sessionId = typeof p.id === 'number' ? p.id : new Date(createdAt).getTime();

          if (!Array.isArray(p.items)) return;

          p.items.forEach((it: any, index: number) => {
            const unitPrice =
              typeof it.unitPrice === 'number'
                ? it.unitPrice
                : typeof it.unitPriceCents === 'number'
                ? it.unitPriceCents / 100
                : it.subtotal && it.quantity
                ? it.subtotal / it.quantity
                : 0;

            const familyId =
              it.familyId ||
              it.family_id ||
              it.name ||
              `item-${index}`;

            const displayName =
              it.familyDisplayName ||
              it.family_display_name ||
              it.name ||
              'Item';
            
            const productName = it.name || displayName;
            const categoryId = it.categoryId || it.category_id || 'outros';

            items.push({
              productName,
              normalizedName: productName.toLowerCase(),
              familyId,
              familyDisplayName: displayName,
              unitPriceCents: Math.round(unitPrice * 100),
              dateTime: createdAt,
              sessionId,
              categoryId,
              volume_ml: it.volume_ml,
            } as PriceHistoryItem);
          });
        });

        setPriceHistory(items);
      } catch (e) {
        console.error('Erro ao carregar histórico de preços:', e);
      } finally {
        setLoading(false);
      }
    }

    load();
  }, []);

  // memos SEM conditional return antes deles
  const filteredHistory = useMemo(() => {
    const now = new Date();
    const periodStart = new Date(now.getTime() - period * 24 * 60 * 60 * 1000);
    return priceHistory.filter(
      item => new Date(item.dateTime).getTime() >= periodStart.getTime(),
    );
  }, [priceHistory, period]);

  const groupedHistory = useMemo(() => {
    const itemsByFamily = filteredHistory.reduce((acc, item) => {
      const { familyId } = item;
      if (!acc[familyId]) acc[familyId] = [];
      acc[familyId].push(item);
      return acc;
    }, {} as Record<string, PriceHistoryItem[]>);

    const grouped: Record<string, GroupedProductData> = {};
    Object.entries(itemsByFamily).forEach(([familyId, items]: [string, PriceHistoryItem[]]) => {
      if (!items.length) return;
      const stats = computePriceStats(items);
      const displayName = items[0].familyDisplayName;
      grouped[familyId] = { stats, items, displayName };
    });

    return grouped;
  }, [filteredHistory]);

  const filteredProducts = useMemo(() => {
    return (Object.entries(groupedHistory) as [string, GroupedProductData][])
      .filter(([, data]) =>
        data.displayName.toLowerCase().includes(searchTerm.toLowerCase()),
      )
      .sort(([, a], [, b]) => a.displayName.localeCompare(b.displayName));
  }, [groupedHistory, searchTerm]);

  const renderProductCard = (
    key: string,
    name: string,
    data: GroupedProductData,
  ) => {
    const { stats } = data;
    if (!stats.lastPrice) return null;

    const lastPrice = stats.lastPrice.unitPriceCents;
    const avgPrice = stats.averagePriceCents ?? lastPrice;
    const priceChange = lastPrice - avgPrice;
    const percentageChange =
      avgPrice > 0 ? (priceChange / avgPrice) * 100 : 0;

    const changeColor =
      priceChange > 0.01 * avgPrice
        ? 'text-red-400'
        : priceChange < -0.01 * avgPrice
        ? 'text-green-400'
        : 'text-text-secondary';

    return (
      <motion.button
        key={key}
        onClick={() =>
          setSelectedProduct({
            name,
            items: data.items,
          })
        }
        className="w-full bg-surface-dark p-4 rounded-2xl text-left"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div className="flex justify-between items-start">
          <h3 className="font-bold text-lg text-text-primary pr-2">{name}</h3>
          <p className={`text-lg font-bold text-right ${changeColor}`}>
            {formatCentsToBRL(lastPrice)}
          </p>
        </div>
        <div className="text-xs text-text-secondary mt-2">
          <span className={`${changeColor} font-semibold`}>
            {percentageChange.toFixed(1).replace('.', ',')}%
          </span>{' '}
          vs. média de {formatCentsToBRL(avgPrice)}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <div className="bg-primary-dark/50 p-2 rounded-lg">
            <p className="text-xs text-text-secondary">Menor Preço</p>
            <p className="font-bold text-text-primary">
              {formatCentsToBRL(stats.minPriceCents ?? 0)}
            </p>
          </div>
          <div className="bg-primary-dark/50 p-2 rounded-lg">
            <p className="text-xs text-text-secondary">Maior Preço</p>
            <p className="font-bold text-text-primary">
              {formatCentsToBRL(stats.maxPriceCents ?? 0)}
            </p>
          </div>
        </div>
      </motion.button>
    );
  };

  // detalhe de produto (depois de TODOS os hooks)
  if (selectedProduct) {
    return (
      <ProductDetailView
        productName={selectedProduct.name}
        items={selectedProduct.items}
        onBack={() => setSelectedProduct(null)}
      />
    );
  }

  // UI principal com header + skeleton / lista
  return (
    <div className="h-full flex flex-col max-w-md mx-auto relative overflow-hidden">
      <header className="flex items-center p-4 shrink-0">
        <button
          onClick={onBack}
          className="p-2 -ml-2 text-text-secondary hover:text-text-primary"
        >
          <i className="fa-solid fa-arrow-left text-2xl"></i>
        </button>
        <div className="mx-auto text-center">
            <h1 className="text-xl font-bold text-text-primary flex items-center justify-center gap-2">
                <div className="w-6 h-6 text-accent-start flex items-center justify-center">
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
                Histórico de Preços
            </h1>
            <p className="text-xs text-text-secondary">
                Veja quanto cada produto variou ao longo do tempo
            </p>
        </div>
        <div className="w-8"></div>
      </header>

      {loading ? (
        <>
          <div className="px-4 mt-2 space-y-3">
            <div className="flex justify-center space-x-2">
              <div className="h-8 w-20 bg-surface-dark/60 rounded-full animate-pulse" />
              <div className="h-8 w-20 bg-surface-dark/40 rounded-full animate-pulse" />
              <div className="h-8 w-24 bg-surface-dark/30 rounded-full animate-pulse" />
            </div>
            <div className="h-11 w-full bg-surface-dark/60 rounded-xl animate-pulse" />
          </div>

          <div className="flex-grow px-4 pb-4 pt-4 space-y-3">
            <div className="h-20 w-full bg-surface-dark/60 rounded-2xl animate-pulse" />
            <div className="h-20 w-full bg-surface-dark/40 rounded-2xl animate-pulse" />
            <div className="h-20 w-full bg-surface-dark/30 rounded-2xl animate-pulse" />
          </div>
        </>
      ) : (
        <>
          <div className="px-4 mb-4 space-y-3">
            <div className="flex justify-center space-x-2">
              <PeriodButton
                label="30 dias"
                value={30}
                current={period}
                onClick={setPeriod}
              />
              <PeriodButton
                label="3 meses"
                value={90}
                current={period}
                onClick={setPeriod}
              />
              <PeriodButton
                label="12 meses"
                value={365}
                current={period}
                onClick={setPeriod}
              />
            </div>
            <div className="relative">
              <i className="fa-solid fa-search absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary"></i>
              <input
                type="text"
                placeholder="Buscar produto (ex: arroz, leite...)"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full bg-surface-dark p-3 pl-12 rounded-xl border border-transparent focus:ring-2 focus:ring-accent-start focus:outline-none"
              />
            </div>
          </div>

          <div className="flex-grow overflow-y-auto px-4 pb-4">
            {filteredProducts.length > 0 ? (
              <div className="space-y-3">
                {filteredProducts.map(([familyId, data]) =>
                  renderProductCard(familyId, data.displayName, data),
                )}
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center text-text-secondary p-4">
                <i className="fa-solid fa-tags text-4xl mb-3"></i>
                <p className="font-semibold">Nenhum histórico de preços</p>
                <p className="text-sm">
                  Os preços dos itens das suas compras aparecerão aqui.
                </p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default PriceHistoryScreen;