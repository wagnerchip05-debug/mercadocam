// services/purchaseService.ts
const API_BASE = "https://mercadocam-api-331743277666.us-west1.run.app";

export interface PurchaseItemPayload {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  pricingMode?: string;

  // 👇 novos campos que a gente PRECISA mandar
  familyId?: string | null;
  familyDisplayName?: string | null;
  categoryId?: string | null;
}

export interface SavePurchasePayload {
  email: string;
  total: number;
  items: PurchaseItemPayload[];
}

type UsageMode = "text" | "image" | "audio" | "purchase";

interface CheckUsageResponse {
  allowed?: boolean;
  remaining?: Record<string, number>;
  message?: string;
  code?: string;
  mode?: UsageMode;
  upgradeUrl?: string;
}

// 🔥 erro customizado para identificar limite
export class UsageLimitError extends Error {
  code?: string;
  mode?: UsageMode;
  upgradeUrl?: string;

  constructor(
    msg: string,
    info?: { code?: string; mode?: UsageMode; upgradeUrl?: string }
  ) {
    super(msg);
    this.name = "UsageLimitError";
    this.code = info?.code;
    this.mode = info?.mode;
    this.upgradeUrl = info?.upgradeUrl;
  }
}

// ====================================================
// CHAMA O BACKEND /check-usage ANTES DE SALVAR COMPRA
// ====================================================
async function checkUsage(
  email: string,
  mode: UsageMode
): Promise<CheckUsageResponse | null> {
  try {
    const res = await fetch(`${API_BASE}/check-usage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, mode }),
    });

    const data = (await res.json().catch(() => null)) as CheckUsageResponse;

    console.log("[CHECK-USAGE PURCHASE]", data);

    return data;
  } catch (err) {
    console.error("[CHECK-USAGE] erro:", err);
    return null; // deixa passar se der falha inesperada
  }
}

// ==========================
// SALVAR COMPRA (COM LIMITE)
// ==========================
async function savePurchase(payload: SavePurchasePayload) {
  // 1️⃣ Checa limite ANTES de salvar
  const usage = await checkUsage(payload.email, "purchase");

  if (usage && usage.allowed === false) {
    throw new UsageLimitError(
      usage.message ||
        `Você atingiu o limite de compras do plano gratuito, para continuar usando acesse ${usage.upgradeUrl}`,
      {
        code: usage.code,
        mode: usage.mode,
        upgradeUrl: usage.upgradeUrl,
      }
    );
  }

  // 2️⃣ Se allowed === true → salva normalmente
  const res = await fetch(`${API_BASE}/add-purchase`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Erro ao salvar compra (${res.status}): ${text}`);
  }

  // backend retorna { ok, message }
  return res.json().catch(() => null);
}

// lista compras por email -> backend responde { ok, purchases }
async function listByEmail(email: string) {
  const res = await fetch(
    `${API_BASE}/purchases?email=${encodeURIComponent(email)}`
  );

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Erro ao buscar compras (${res.status}): ${text}`);
  }

  return res.json(); // { ok, purchases }
}

export default {
  savePurchase,
  listByEmail,
};
