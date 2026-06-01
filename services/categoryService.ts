import {
  PRODUCT_SYNONYMS,
  PRODUCT_DETAILS_MAP,
  AMBIGUOUS_TERMS,
  ProductKey,
  ProductDetails,
  Disambiguation
} from '../data/productFamilyRules';
import { CATEGORY_RULES as CATEGORY_RULES_DATA } from '../data/categoryRules';

export const CATEGORY_RULES = CATEGORY_RULES_DATA;

// --- Tipos de Resultado da Normalização ---
export type ResolvedProduct = {
  type: 'resolved';
  key: ProductKey;
  details: ProductDetails;
};
export type AmbiguousProduct = {
  type: 'ambiguous';
  term: string;
  details: Disambiguation;
};
export type UnresolvedProduct = {
  type: 'unresolved';
  originalName: string;
};
export type NormalizationResult = ResolvedProduct | AmbiguousProduct | UnresolvedProduct;


// --- Lógica de Normalização ---

// Pré-computa uma lista de sinônimos ordenada para garantir que as correspondências mais longas/específicas tenham prioridade.
const sortedSynonyms = Object.entries(PRODUCT_SYNONYMS)
  .flatMap(([key, synonyms]) =>
    synonyms.map(synonym => ({
      key: key as ProductKey,
      synonym: synonym.normalize("NFD").replace(/[\u0300-\u036f]/g, ""), // Normaliza o sinônimo também
    }))
  )
  .sort((a, b) => b.synonym.length - a.synonym.length);


/**
 * Normaliza um nome de produto bruto para uma chave canônica, lidando com sinônimos e ambiguidades.
 * @param rawName O nome do produto vindo do usuário ou OCR.
 * @param source A origem da entrada ('chat' ou 'ocr'), para decidir se deve fazer perguntas de desambiguação.
 * @returns Um objeto NormalizationResult.
 */
export function normalizeProduct(rawName: string, source: 'chat' | 'ocr'): NormalizationResult {
  const cleanedName = rawName
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  // 1. Verifica se é um termo ambíguo do chat
  if (source === 'chat') {
    const ambiguousMatch = Object.keys(AMBIGUOUS_TERMS).find(term => term === cleanedName);
    if (ambiguousMatch) {
      return {
        type: 'ambiguous',
        term: ambiguousMatch,
        details: AMBIGUOUS_TERMS[ambiguousMatch],
      };
    }
  }

  // 2. Procura pela correspondência de sinônimo mais específica
  for (const { key, synonym } of sortedSynonyms) {
    if (cleanedName.includes(synonym)) {
      const details = PRODUCT_DETAILS_MAP[key];
      if (details) {
        return {
          type: 'resolved',
          key,
          details,
        };
      }
    }
  }
  
  // 3. Se nenhuma correspondência for encontrada, retorna como não resolvido.
  return {
    type: 'unresolved',
    originalName: rawName,
  };
}

/**
 * Obtém os detalhes de um produto a partir de sua chave canônica.
 * @param key A chave do produto (ex: 'BANANA_NANICA_KG').
 * @returns Os detalhes do produto ou null se a chave não for encontrada.
 */
export function getProductDetails(key: ProductKey): ProductDetails | null {
  return PRODUCT_DETAILS_MAP[key] || null;
}

/**
 * Classifica a categoria de um item com base em seu nome bruto (usado como fallback).
 * @param rawName O nome bruto do produto.
 * @returns O ID da categoria.
 */
export function classifyCategory(rawName: string): string {
  const normalized = rawName
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  for (const cat of CATEGORY_RULES) {
    if (cat.id === 'outros') continue;
    if (cat.keywords.some(k => normalized.includes(k))) {
      return cat.id;
    }
  }
  return "outros";
}
