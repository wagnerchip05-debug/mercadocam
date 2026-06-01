import { useState, useEffect, useCallback } from 'react';
import { Session, SessionItem } from '../types';
import { getProductDetails, normalizeProduct, classifyCategory } from '../services/categoryService';
import { authService } from '../services/authService';
import purchaseService, { UsageLimitError } from "../services/purchaseService";

const SESSIONS_KEY = 'mercadoCam_sessions';
const ITEMS_KEY = 'mercadoCam_session_items';
const PRE_SHOPPING_LIST_KEY = 'mercadoCam_pre_shopping_list';
const FOUND_PRE_SHOPPING_ITEMS_KEY = 'mercadoCam_found_pre_shopping_items';
const PRICE_HISTORY_KEY = 'mercadoCam_price_history';

const API_BASE = 'https://mercadocam-api-331743277666.us-west1.run.app';
const PENDING_PURCHASES_KEY = 'mercadoCam_pending_purchases';

function savePendingPurchase(payload: any) {
  try {
    const queue = JSON.parse(localStorage.getItem(PENDING_PURCHASES_KEY) || '[]');
    queue.push({
      ...payload,
      localId: `${Date.now()}-${Math.random()}`,
      createdAt: new Date().toISOString(),
    });
    localStorage.setItem(PENDING_PURCHASES_KEY, JSON.stringify(queue));
  } catch (e) {
    console.error('Erro ao salvar compra pendente localmente:', e);
  }
}

async function syncPendingPurchases() {
  try {
    const stored = localStorage.getItem(PENDING_PURCHASES_KEY);
    if (!stored) return;

    const queue: any[] = JSON.parse(stored);
    if (!Array.isArray(queue) || queue.length === 0) return;

    const sessionUser = authService.getSession();
    if (!sessionUser?.email) {
      console.warn('Sem usuário logado ao sincronizar pendências.');
      return;
    }

    const stillPending: any[] = [];

    for (const purchase of queue) {
      try {
        const res = await fetch(`${API_BASE}/add-purchase`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(purchase),
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok || !data.ok) {
          stillPending.push(purchase);
        }
      } catch (err) {
        console.error('Erro ao reenviar compra pendente:', err);
        stillPending.push(purchase);
      }
    }

    localStorage.setItem(PENDING_PURCHASES_KEY, JSON.stringify(stillPending));
  } catch (e) {
    console.error('Erro geral ao sincronizar compras pendentes:', e);
  }
}

export function useShoppingSession() {
  useEffect(() => {
    syncPendingPurchases();
    const handler = () => syncPendingPurchases();
    window.addEventListener('online', handler);
    return () => window.removeEventListener('online', handler);
  }, []);

  const [sessions, setSessions] = useState<Session[]>(() => {
    try {
      const saved = localStorage.getItem(SESSIONS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
      return [];
    } catch (error) {
      console.error("Failed to parse sessions from localStorage. Clearing corrupted data.", error);
      localStorage.removeItem(SESSIONS_KEY);
      return [];
    }
  });

  const [items, setItems] = useState<SessionItem[]>(() => {
    try {
      const saved = localStorage.getItem(ITEMS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
      return [];
    } catch (error) {
      console.error("Failed to parse session items from localStorage. Clearing corrupted data.", error);
      localStorage.removeItem(ITEMS_KEY);
      return [];
    }
  });

  const [preShoppingList, setPreShoppingList] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(PRE_SHOPPING_LIST_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (error) {
      console.error("Failed to parse pre-shopping list from localStorage.", error);
      return [];
    }
  });

  const [foundPreShoppingItems, setFoundPreShoppingItems] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(FOUND_PRE_SHOPPING_ITEMS_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (error) {
      console.error("Failed to parse found pre-shopping items from localStorage.", error);
      return [];
    }
  });

  const [sessionLimitError, setSessionLimitError] = useState<{
    message: string;
    upgradeUrl?: string | null;
  } | null>(null);

  const clearSessionLimitError = useCallback(() => {
    setSessionLimitError(null);
  }, []);

  useEffect(() => {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
  }, [sessions]);

  useEffect(() => {
    localStorage.setItem(ITEMS_KEY, JSON.stringify(items));
  }, [items]);
  
  useEffect(() => {
    localStorage.setItem(PRE_SHOPPING_LIST_KEY, JSON.stringify(preShoppingList));
  }, [preShoppingList]);

  useEffect(() => {
    localStorage.setItem(FOUND_PRE_SHOPPING_ITEMS_KEY, JSON.stringify(foundPreShoppingItems));
  }, [foundPreShoppingItems]);

  useEffect(() => {
    const syncRemotePurchases = async () => {
      try {
        const sessionUser = authService.getSession();
        if (!sessionUser?.email) {
          return;
        }

        const res = await fetch(
          `${API_BASE}/purchases?email=${encodeURIComponent(sessionUser.email)}`
        );
        const data = await res.json();

        if (!res.ok || !data.ok || !Array.isArray(data.purchases)) {
          console.warn('Não consegui carregar compras do servidor:', data?.message);
          return;
        }

        const remoteSessions: Session[] = data.purchases.map((p: any, idx: number) => {
          const createdAt = p.createdAt || new Date().toISOString();
          const id = new Date(createdAt).getTime() + idx;
          const totalReais = typeof p.total === 'number' ? p.total : 0;

          return {
            id,
            dateIso: createdAt,
            isOpen: false,
            totalCents: Math.round(totalReais * 100),
          };
        });

        setSessions(prev => {
          const merged = [...prev];
          remoteSessions.forEach(rs => {
            const exists = merged.some(s =>
              !s.isOpen &&
              s.dateIso === rs.dateIso &&
              s.totalCents === rs.totalCents
            );
            if (!exists) {
              merged.push(rs);
            }
          });
          return merged;
        });
      } catch (err) {
        console.error('Erro ao sincronizar compras do servidor:', err);
      }
    };

    syncRemotePurchases();
  }, []);

  const activeSession = sessions.find(s => s.isOpen);
  const pastSessions = sessions.filter(s => !s.isOpen);
  const activeSessionItems = activeSession ? items.filter(i => i.sessionId === activeSession.id) : [];

  const createNewPreShoppingList = useCallback((items: string[]) => {
    setPreShoppingList(items);
    setFoundPreShoppingItems([]);
  }, []);
  
  const markItemsInPreShoppingListAsFound = useCallback((itemsToFind: string[]) => {
    const normalizedItemsToFind = itemsToFind.map(i => i.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
    
    setFoundPreShoppingItems(currentFound => {
      const newFoundItems = new Set(currentFound);
      preShoppingList.forEach(listItem => {
        const normalizedListItem = listItem.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        if (normalizedItemsToFind.some(itemToFind => normalizedListItem.includes(itemToFind) || itemToFind.includes(normalizedListItem))) {
          newFoundItems.add(listItem);
        }
      });
      if (newFoundItems.size > currentFound.length) {
        return Array.from(newFoundItems);
      }
      return currentFound;
    });
  }, [preShoppingList]);

  const clearPreShoppingList = useCallback(() => {
    setPreShoppingList([]);
    setFoundPreShoppingItems([]);
  }, []);

  const clearAllUserData = useCallback(() => {
    setSessions([]);
    setItems([]);
    setPreShoppingList([]);
    setFoundPreShoppingItems([]);
    localStorage.removeItem(SESSIONS_KEY);
    localStorage.removeItem(ITEMS_KEY);
    localStorage.removeItem(PRE_SHOPPING_LIST_KEY);
    localStorage.removeItem(FOUND_PRE_SHOPPING_ITEMS_KEY);
    localStorage.removeItem(PRICE_HISTORY_KEY);
    localStorage.removeItem(PENDING_PURCHASES_KEY);
  }, []);

  useEffect(() => {
    if (activeSession) {
      const newTotalCents = items
        .filter(item => item.sessionId === activeSession.id)
        .reduce((sum, item) => sum + item.subtotalCents, 0);

      if (newTotalCents !== activeSession.totalCents) {
        setSessions(prevSessions =>
          prevSessions.map(session =>
            session.id === activeSession.id
              ? { ...session, totalCents: newTotalCents }
              : session
          )
        );
      }
    }
  }, [items, activeSession]);

  const startSession = useCallback(() => {
    if (activeSession) return;
    const newSession: Session = {
      id: Date.now(),
      dateIso: new Date().toISOString(),
      isOpen: true,
      totalCents: 0,
    };
    setSessions(prev => [...prev, newSession]);
  }, [activeSession]);

  const addItemToSession = useCallback((itemData: Omit<SessionItem, 'id' | 'sessionId' | 'photoPath' | 'categoryId'>, photoFile?: File) => {
    if (!activeSession) return null;

    const productDetails = getProductDetails(itemData.familyId);

    const newSessionItem: SessionItem = {
      ...itemData,
      id: `${Date.now()}-${itemData.name}`,
      sessionId: activeSession.id,
      photoPath: photoFile ? URL.createObjectURL(photoFile) : '',
      pricingMode: itemData.pricingMode || 'per_unit',
      categoryId: productDetails?.categoryId || classifyCategory(itemData.name) || 'outros',
    };
    
    setItems(currentItems => [...currentItems, newSessionItem]);
    
    if (preShoppingList.length > 0) {
      const unfoundItems = preShoppingList.filter(i => !foundPreShoppingItems.includes(i));
      if (unfoundItems.length > 0) {
        markItemsInPreShoppingListAsFound([newSessionItem.name, newSessionItem.familyDisplayName]);
      }
    }

    return newSessionItem;
  }, [activeSession, preShoppingList, foundPreShoppingItems, markItemsInPreShoppingListAsFound]);

  const removeItemFromSession = useCallback((itemId: string, quantityToRemove?: number) => {
    setItems(currentItems => {
      const currentItem = currentItems.find(i => i.id === itemId);
      if (!currentItem) return currentItems;

      if (quantityToRemove === undefined || quantityToRemove >= currentItem.qty) {
        return currentItems.filter(i => i.id !== itemId);
      } else {
        return currentItems.map(item =>
          item.id === itemId
            ? {
                ...item,
                qty: item.qty - quantityToRemove,
                subtotalCents: item.unitPriceCents * (item.qty - quantityToRemove),
              }
            : item
        );
      }
    });
  }, []);

  const updateItemQuantity = useCallback((itemId: string, delta: number) => {
    setItems(currentItems => {
      const currentItem = currentItems.find(i => i.id === itemId);
      if (!currentItem) return currentItems;
      
      if (currentItem.pricingMode && currentItem.pricingMode !== 'per_unit') {
        return currentItems;
      }
      
      const newQuantity = currentItem.qty + delta;
      
      if (newQuantity <= 0) {
        return currentItems.filter(item => item.id !== itemId);
      } else {
        return currentItems.map(item => {
          if (item.id === itemId) {
            return {
              ...item,
              qty: newQuantity,
              subtotalCents: item.unitPriceCents * newQuantity,
            };
          }
          return item;
        });
      }
    });
  }, []);
  
  const updateItem = useCallback((itemId: string, updates: Partial<Omit<SessionItem, 'id' | 'sessionId'>>) => {
    setItems(currentItems =>
      currentItems.map(item => {
        if (item.id === itemId) {
          const finalUpdates: Partial<SessionItem> = { ...updates };
          if (updates.name) {
            const normalized = normalizeProduct(updates.name, 'ocr');
            if (normalized.type === 'resolved') {
              finalUpdates.familyId = normalized.key;
              finalUpdates.familyDisplayName = normalized.details.displayName;
              finalUpdates.categoryId = normalized.details.categoryId;
            } else {
              finalUpdates.familyId = updates.name.toLowerCase().replace(/\s/g, '_');
              finalUpdates.familyDisplayName = updates.name;
              finalUpdates.categoryId = classifyCategory(updates.name) || 'outros';
            }
          }
          return { ...item, ...finalUpdates };
        }
        return item;
      })
    );
  }, []);

  // 1️⃣ SUBMIT: Apenas salva no backend/offline, NÃO fecha a sessão visualmente
  const submitPurchase = useCallback(async (): Promise<boolean> => {
    if (!activeSession) return false;

    const total = activeSessionItems.reduce(
      (acc, item) => acc + item.subtotalCents,
      0
    );

    try {
      const sessionUser = authService.getSession();

      if (sessionUser?.email) {
        const payload = {
          email: sessionUser.email,
          total: total / 100,
          items: activeSessionItems.map((item: any) => ({
            id: String(item.id ?? ""),
            name: item.name || item.familyDisplayName,
            quantity: item.qty,
            unitPrice: item.unitPriceCents / 100,
            subtotal: item.subtotalCents / 100,
            pricingMode: item.pricingMode,
            familyId: item.familyId ?? null,
            familyDisplayName: item.familyDisplayName ?? null,
            categoryId:
              item.categoryId ||
              item.category_id ||
              "outros",
          })),
        };

        try {
          await purchaseService.savePurchase(payload);
        } catch (err: any) {
          if (err instanceof UsageLimitError) {
            setSessionLimitError({
              message: err.message,
              upgradeUrl: err.upgradeUrl,
            });
            return false;
          }

          console.error("Erro ao salvar compra na API:", err);
          savePendingPurchase({
            email: payload.email,
            totalCents: total,
            total: payload.total,
            items: payload.items,
          });
        }
      } else {
        savePendingPurchase({
          email: null,
          totalCents: total,
          total: total / 100,
          items: activeSessionItems.map((item: any) => ({
            id: String(item.id ?? ""),
            name: item.name || item.familyDisplayName,
            quantity: item.qty,
            unitPrice: item.unitPriceCents / 100,
            subtotal: item.subtotalCents / 100,
            pricingMode: item.pricingMode,
            familyId: item.familyId ?? null,
            familyDisplayName: item.familyDisplayName ?? null,
            categoryId:
              item.categoryId ||
              item.category_id ||
              "outros",
          })),
        });
      }
    } catch (err) {
      console.error("Erro inesperado ao finalizar sessão:", err);
      savePendingPurchase({
        email: authService.getSession()?.email || null,
        totalCents: total,
        total: total / 100,
        items: activeSessionItems.map((item: any) => ({
          id: String(item.id ?? ""),
          name: item.name || item.familyDisplayName,
          quantity: item.qty,
          unitPrice: item.unitPriceCents / 100,
          subtotal: item.subtotalCents / 100,
          pricingMode: item.pricingMode,
          familyId: item.familyId ?? null,
          familyDisplayName: item.familyDisplayName ?? null,
          categoryId:
            item.categoryId ||
            item.category_id ||
            "outros",
        })),
      });
    }

    return true; // Sucesso, permite mostrar o resumo
  }, [activeSession, activeSessionItems]);

  // 2️⃣ CLOSE: Efetivamente fecha a sessão e limpa a tela
  const closeSession = useCallback(() => {
    if (!activeSession) return;

    const total = activeSessionItems.reduce(
        (acc, item) => acc + item.subtotalCents,
        0
    );

    setSessions(prev =>
      prev.map(s =>
        s.id === activeSession.id ? { ...s, isOpen: false, totalCents: total } : s
      )
    );

    clearPreShoppingList();
  }, [activeSession, activeSessionItems, clearPreShoppingList]);

  const cancelSession = useCallback(() => {
    if (!activeSession) return;
    setSessions(prev => prev.filter(s => s.id !== activeSession.id));
    setItems(currentItems => currentItems.filter(i => i.sessionId !== activeSession.id));
    clearPreShoppingList();
  }, [activeSession, clearPreShoppingList]);

  return {
    activeSession,
    activeSessionItems,
    pastSessions,
    allItems: items,
    preShoppingList,
    foundPreShoppingItems,
    startSession,
    submitPurchase, // Exported correctly
    closeSession,   // Exported correctly
    cancelSession,
    addItemToSession,
    removeItemFromSession,
    updateItemQuantity,
    updateItem,
    createNewPreShoppingList,
    markItemsInPreShoppingListAsFound,
    clearPreShoppingList,
    clearAllUserData,
    sessionLimitError,
    clearSessionLimitError,
  };
}