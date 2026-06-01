export type ProductKey = string;

export interface ProductDetails {
  displayName: string;
  categoryId: string;
}

export interface Disambiguation {
  message: string;
  options: Record<string, ProductKey>;
}

export const PRODUCT_DETAILS_MAP: Record<string, ProductDetails> = {
  // Hortifruti
  ABACATE_KG: { displayName: "Abacate", categoryId: "hortifruti" },
  BANANA_NANICA_KG: { displayName: "Banana Nanica", categoryId: "hortifruti" },
  BANANA_PRATA_KG: { displayName: "Banana Prata", categoryId: "hortifruti" },
  BANANA_DA_TERRA_KG: { displayName: "Banana da Terra", categoryId: "hortifruti" },
  BATATA_DOCE_KG: { displayName: "Batata Doce", categoryId: "hortifruti" },
  BATATA_INGLESA_KG: { displayName: "Batata Inglesa", categoryId: "hortifruti" },
  CEBOLA_BRANCA_KG: { displayName: "Cebola Branca", categoryId: "hortifruti" },
  CEBOLA_ROXA_KG: { displayName: "Cebola Roxa", categoryId: "hortifruti" },
  CENOURA_KG: { displayName: "Cenoura", categoryId: "hortifruti" },
  MANDIOCA_KG: { displayName: "Mandioca", categoryId: "hortifruti" },
  MANGA_TOMMY_KG: { displayName: "Manga Tommy", categoryId: "hortifruti" },
  PERA_KG: { displayName: "Pêra", categoryId: "hortifruti" },
  PIMENTAO_VERDE_KG: { displayName: "Pimentão Verde", categoryId: "hortifruti" },
  PIMENTAO_VERMELHO_KG: { displayName: "Pimentão Vermelho", categoryId: "hortifruti" },
  TOMATE_SALADA_KG: { displayName: "Tomate Salada", categoryId: "hortifruti" },
  TOMATE_ITALIANO_KG: { displayName: "Tomate Italiano", categoryId: "hortifruti" },
  TANGERINA_PONKAN_KG: { displayName: "Tangerina Ponkan", categoryId: "hortifruti" },

  // Outros / Laticinios / Açougue (from provided snippet)
  SALSICHA: { displayName: "Salsicha", categoryId: "laticinios" },
  LINGUICA_CALABRESA: { displayName: "Linguiça Calabresa", categoryId: "acougue" },
  LINGUICA_REFRIGERADA: { displayName: "Linguiça Toscana Fresca", categoryId: "acougue" },
  OVOS: { displayName: "Ovos", categoryId: "laticinios" },
  
  // Common Basics
  ARROZ: { displayName: "Arroz", categoryId: "mercearia" },
  FEIJAO: { displayName: "Feijão", categoryId: "mercearia" },
  LEITE: { displayName: "Leite", categoryId: "laticinios" },
  PAO_FRANCES: { displayName: "Pão Francês", categoryId: "padaria" },
  CARNE_MOIDA: { displayName: "Carne Moída", categoryId: "acougue" },
  FRANGO: { displayName: "Frango", categoryId: "acougue" }
};

export const PRODUCT_SYNONYMS: Record<string, string[]> = {
  BATATA_INGLESA_KG: ["batata", "batata inglesa", "batata lavada"],
  BATATA_DOCE_KG: ["batata doce"],
  CEBOLA_BRANCA_KG: ["cebola", "cebola branca"],
  CEBOLA_ROXA_KG: ["cebola roxa"],
  TOMATE_ITALIANO_KG: ["tomate", "tomate italiano"],
  TOMATE_SALADA_KG: ["tomate salada", "tomate longa vida"],
  BANANA_PRATA_KG: ["banana", "banana prata"],
  BANANA_NANICA_KG: ["banana nanica", "banana dagua"],
  SALSICHA: ["salsicha", "vina"],
  LINGUICA_CALABRESA: ["linguica calabresa", "calabresa"],
  OVOS: ["ovo", "ovos", "duzia de ovos"],
  PAO_FRANCES: ["pao", "pao frances", "pao de sal"],
  ARROZ: ["arroz", "arroz branco", "arroz parboilizado"],
  FEIJAO: ["feijao", "feijao carioca", "feijao preto"],
  LEITE: ["leite", "leite integral", "leite desnatado"],
};

export const AMBIGUOUS_TERMS: Record<string, Disambiguation> = {
  "batata": {
      message: "Qual tipo de batata?",
      options: {
          "Inglesa / Lavada": "BATATA_INGLESA_KG",
          "Doce": "BATATA_DOCE_KG"
      }
  },
  "cebola": {
      message: "Qual tipo de cebola?",
      options: {
          "Branca": "CEBOLA_BRANCA_KG",
          "Roxa": "CEBOLA_ROXA_KG"
      }
  },
  "banana": {
      message: "Qual tipo de banana?",
      options: {
          "Prata": "BANANA_PRATA_KG",
          "Nanica": "BANANA_NANICA_KG",
          "Da Terra": "BANANA_DA_TERRA_KG"
      }
  },
  "tomate": {
      message: "Qual tipo de tomate?",
      options: {
          "Italiano": "TOMATE_ITALIANO_KG",
          "Salada": "TOMATE_SALADA_KG"
      }
  },
  "pimentao": {
      message: "Qual cor de pimentão?",
      options: {
          "Verde": "PIMENTAO_VERDE_KG",
          "Vermelho": "PIMENTAO_VERMELHO_KG"
      }
  }
};