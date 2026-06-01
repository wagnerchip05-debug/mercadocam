
export type Screen = 'home' | 'history' | 'price_history' | 'analytics_dashboard' | 'help' | 'profile' | 'login' | 'register';

export enum RecognitionMode {
  TAG = 'ETIQUETA',
  CART = 'CARRINHO',
}

export interface Session {
  id: number;
  dateIso: string;
  isOpen: boolean;
  totalCents: number;
}

export interface SessionItem {
  id: string;
  sessionId: number;
  name: string;
  qty: number; // For unit items: count. For weight items: weight in kg or grams.
  unitPriceCents: number;
  subtotalCents: number;
  photoPath: string;
  pricingMode?: 'per_unit' | 'per_kg' | 'per_g' | 'per_100g';
  packWeightKg?: number | null;
  isEstimate?: boolean;
  estimatedFromUnits?: number;
  categoryId: string;
  familyId: string; // Canonical product key, e.g., 'MANDIOCA_KG'
  familyDisplayName: string; // User-friendly name, e.g., 'Mandioca'
  volume_ml?: number | null;
}

// New types based on the AI's conversational state
export interface SessionStateItem {
  id: string; // Added ID from AI
  name: string;
  qty: number;
  unitPrice: number; // decimal
  subtotal: number; // decimal
  volume_ml?: number | null;
}

export interface SessionState {
  session: {
    currency: "BRL";
    items: SessionStateItem[];
    total: number; // decimal
  };
  pending: {
    type: "awaiting_qty" | "awaiting_price" | "awaiting_confirm" | null;
    itemId: string | null;
    name: string | null;
    lastPrompt: string | null;
  };
  lastAction: {
    type: "added" | "updated" | "deleted" | "none";
    itemId: string | null;
  };
}

export interface QuickReplyCard {
  label: string;
  action: string;
  enabled?: boolean;
  data?: any;
}

// FIX: Add missing types for ConfirmItemScreen.tsx
// Types for the old one-shot image analysis flow, kept for ConfirmItemScreen.tsx compatibility
export interface GeminiCartItem {
  id: string;
  name: string;
  confidence: number;
  bbox: [number, number, number, number];
}

export interface GeminiCartResponse {
  mode: 'cart';
  items: GeminiCartItem[];
  notes?: string | null;
}

export interface PriceCandidate {
  valueCents: number;
  confidence: number;
}

export interface TagOcrItem {
  name: string;
  unitPriceCents: number;
  qty: number;
  subtotalCents: number;
  confidence: number;
  pricingMode?: 'per_unit' | 'per_kg'; // Added to support scale label detection
}

export interface TagOcrResult {
  mode: 'tag';
  store?: string | null;
  date_iso?: string | null;
  items: TagOcrItem[];
  price_candidates?: PriceCandidate[];
  notes?: string | null;
}

export type GeminiResponse = GeminiCartResponse | TagOcrResult;

// Types for new features
export interface ItemListCardData {
  title: string;
  items: {
      name: string;
      summary: string;
      subtotalBRL: number;
  }[];
  totalBRL: number;
}

export interface UpgradeCardData {
  title: string;
  description: string;
  url: string;
  actionLabel: string;
  icon?: string; // Added icon support
}

export interface ChatMessageData {
  id: number | string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string; // Time the message was sent
  image?: string;
  audioUrl?: string; // URL for playing back recorded audio
  itemListCard?: ItemListCardData;
  receiptText?: string;
  associatedItemId?: string; // Link message to a specific item for quick actions
  upgradeCard?: UpgradeCardData; // Card to show when limits are reached
}

export interface PendingItem {
  id: string;
  name: string;
  pricingMode: 'per_unit' | 'per_kg' | 'per_g' | 'per_100g';
  unitPriceBRL: number;
  packWeightKg?: number | null;
  needsClarification?: boolean;
  clarifyMessage?: string;
  familyId: string;
  familyDisplayName: string;
  volume_ml?: number | null;
}

export interface PriceHistoryItem {
  productName: string;
  normalizedName: string;
  familyId: string;
  familyDisplayName: string;
  unitPriceCents: number;
  dateTime: string; // ISO string
  sessionId: number;
  categoryId: string;
  volume_ml?: number | null;
}

export interface PriceStats {
  lastPrice: PriceHistoryItem | null;
  averagePriceCents: number | null;
  minPriceCents: number | null;
  maxPriceCents: number | null;
  historyCount: number;
}

export interface AuthUser {
  email: string;
  name: string; // Make name mandatory
  planType?: string;
  planStatus?: string;
  periodEnd?: string | null;
  freeConsumed?: boolean;
  // Add other user profile data here if needed, e.g., id
}

export interface RegisteredUser {
  email: string;
  name: string; // Make name mandatory
  passwordHash: string; // Em um app real, seria um hash seguro. Aqui, para simulação, será a senha em texto simples.
}