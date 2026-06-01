import { useState, useEffect, useCallback } from 'react';
import { SessionItem, PriceHistoryItem, PriceStats } from '../types';
import { normalizeProduct } from '../services/categoryService';

const PRICE_HISTORY_KEY = 'mercadoCam_price_history';

export function usePriceHistory() {
  const [history, setHistory] = useState<PriceHistoryItem[]>(() => {
    try {
      const saved = localStorage.getItem(PRICE_HISTORY_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
      return [];
    } catch (error) {
      console.error("Failed to load price history from localStorage. Clearing corrupted data.", error);
      localStorage.removeItem(PRICE_HISTORY_KEY);
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(PRICE_HISTORY_KEY, JSON.stringify(history));
    } catch (error) {
      console.error("Failed to save price history to localStorage", error);
    }
  }, [history]);

  const addPriceRecord = useCallback((item: SessionItem) => {
    const newRecord: PriceHistoryItem = {
      productName: item.name,
      normalizedName: item.name.toLowerCase(),
      familyId: item.familyId,
      familyDisplayName: item.familyDisplayName,
      unitPriceCents: item.unitPriceCents,
      dateTime: new Date().toISOString(),
      sessionId: item.sessionId,
      categoryId: item.categoryId,
      volume_ml: item.volume_ml,
    };
    setHistory(prev => [...prev, newRecord]);
  }, []);

  const findLastPrice = useCallback((familyId: string): PriceHistoryItem | null => {
    const matchingItems = history.filter(item => item.familyId === familyId);
    if (matchingItems.length === 0) {
      return null;
    }
    // Sort by date descending to get the most recent record
    matchingItems.sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime());
    return matchingItems[0];
  }, [history]);

  const getProductPriceStats = useCallback((familyId: string): PriceStats => {
    const matchingItems = history.filter(item => item.familyId === familyId);
    const historyCount = matchingItems.length;

    if (historyCount === 0) {
      return { lastPrice: null, averagePriceCents: null, minPriceCents: null, maxPriceCents: null, historyCount: 0 };
    }

    matchingItems.sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime());
    
    const lastPrice = matchingItems[0];
    const prices = matchingItems.map(item => item.unitPriceCents);
    const sum = prices.reduce((a, b) => a + b, 0);
    const averagePriceCents = Math.round(sum / historyCount);
    const minPriceCents = Math.min(...prices);
    const maxPriceCents = Math.max(...prices);

    return { lastPrice, averagePriceCents, minPriceCents, maxPriceCents, historyCount };
  }, [history]);

  return {
    priceHistory: history,
    addPriceRecord,
    findLastPrice,
    getProductPriceStats,
  };
}