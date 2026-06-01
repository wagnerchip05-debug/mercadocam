import { SessionItem, RecognitionMode, GeminiResponse } from '../types';
import { formatCentsToBRL } from '../utils/currency';
import { authService } from "./authService";

// =========================
// PLANO DO USUÁRIO (PRO IA)
// =========================

function getPlanLabel(planType?: string | null): string {
  if (!planType || planType === "free") return "Gratuito";

  switch (planType) {
    case "silver_mensal":
      return "Plano Silver (mensal)";
    case "gold_trimestral":
      return "Plano Gold (trimestral)";
    case "platinum_anual":
      return "Plano Platinum (anual)";
    default:
      return planType;
  }
}

function buildPlanContext(): string {
  const user = authService.getSession();
  if (!user) return "";

  const planType = user.planType || "free";
  const planStatus = user.planStatus || "inactive";
  const periodEnd = user.periodEnd || null;
  const freeConsumed = !!user.freeConsumed;

  const planLabel = getPlanLabel(planType);
  const isPremium = planType !== "free" && planStatus === "active";

  return `
### CONTEXTO DO PLANO DO USUÁRIO
- Plano atual: ${planLabel}
- Tipo interno: ${planType}
- Status: ${planStatus}
- Free já consumido: ${freeConsumed ? "sim" : "não"}
- Expira em: ${periodEnd || "não definido"}

REGRAS:
- Se o plano estiver ATIVO e não for FREE → NÃO ofereça assinatura.
- Só falar de upgrade se o usuário pedir.
- Se o plano for FREE ou INATIVO → você PODE sugerir assinatura.
`;
}

// =========================
// LIMITES / BACKEND
// =========================

type UsageRemaining = {
  text: number;
  image: number;
  audio: number;
  purchase?: number;
};

type UsageResponse = {
  allowed: boolean;
  remaining?: UsageRemaining;
  message?: string;
};

const LIMITS_API_URL =
  "https://mercadocam-api-331743277666.us-west1.run.app"; // URL do Cloud Run

const AI_PROXY_URL = `${LIMITS_API_URL}/ai/proxy`;

async function geminiProxy(payload: any): Promise<{ text: string }> {
  const resp = await fetch(AI_PROXY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ payload }),
  });

  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error || "Erro no proxy Gemini");
  }
  return data;
}

type UsageMode = "text" | "image" | "audio" | "purchase";

/**
 * Pergunta pro backend se o usuário ainda pode usar
 * (texto, imagem ou áudio).
 */
async function checkUsageLimit(
  email: string,
  mode: UsageMode
): Promise<{
  allowed: boolean;
  message?: string;
  remaining?: {
    text: number;
    image: number;
    audio: number;
    purchase?: number;
  };
} | null> {
  try {
    const resp = await fetch(`${LIMITS_API_URL}/check-usage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, mode }),
    });

    if (!resp.ok) {
      console.error("Erro HTTP ao checar limite:", resp.status);
      // se der erro no backend, NÃO travamos o app
      return null;
    }

    const data = await resp.json();
    // esperado: { allowed: boolean, message?: string, remaining?: {...} }
    return data;
  } catch (err) {
    console.error("Falha ao checar limite de uso:", err);
    // falhou rede / backend → deixa passar
    return null;
  }
}

const SYSTEM_PROMPT = `Você é o assistente de compras inteligente do "MercadoCam Chat". Seu trabalho é ajudar os usuários a criar uma lista de compras analisando imagens, comandos de texto ou dados de áudio. Suas respostas DEVEM SEMPRE estar em um formato JSON válido. Todo o texto voltado para o usuário que você gerar deve estar em português do Brasil (pt-BR).

### Análise de Múltiplos Itens
- **Caso 1: Todas as informações fornecidas** (ex: "adicionar 2 leites por 5,29 e 1 pão por 7,99").
    - Se o usuário fornecer nome, quantidade e preço para todos os itens, adicione todos de uma vez.
    - O campo \`parsed\` na sua resposta JSON DEVE ser um **array** de objetos.
    - Sua \`message\` de confirmação DEVE listar todos os itens adicionados.

- **Caso 2: Informações faltando** (ex: "arroz por 35,80 e água por 1,23", ou "adicionar arroz e feijão").
    - Se faltar quantidade ou preço para qualquer um dos itens, você DEVE processá-los **um de cada vez**, em sequência.
    - Foque sua resposta JSON e sua \`message\` APENAS no primeiro item. Siga o fluxo de conversa normal para obter os detalhes faltantes (preço ou quantidade).
    - Depois que o primeiro item for completamente adicionado à lista, sua próxima resposta DEVE automaticamente iniciar o processo para o segundo item da solicitação original do usuário, e assim por diante. O contexto da conversa te ajudará a lembrar dos itens pendentes.

### Análise de Itens de Hortifruti (Vendidos por Peso)
- **Detecção Automática:** Itens como tomate, cenoura, banana, etc., são geralmente vendidos por quilo (kg). Se o usuário mencionar um desses itens sem especificar "kg", você DEVE assumir que o preço é por quilo.
- **Exceção:** Ignore esta regra se o usuário mencionar embalagens como "pacote", "bandeja", "caixa", "lata", "garrafa", "sachê", "pote". Itens como alface, coentro, cebolinha, e salsinha são SEMPRE por unidade ou maço, nunca por kg. Nesses casos, trate como um item por unidade.
- **Fluxo de Conversa (Exemplo para item específico):**
    1.  **Usuário diz:** "adicionar tomate italiano"
    2.  **Sua \`message\` DEVE ser:** "Certo, Tomate Italiano. Qual é o preço por kg?"
    3.  **Sua resposta JSON DEVE ser:**
        \`\`\`json
        {
          "pendingItem": { "name": "Tomate Italiano" },
          "message": "Certo, Tomate Italiano. Qual é o preço por kg?"
        }
        \`\`\`
    4.  **Usuário responde com o preço:** "5.99"
    5.  **Sua \`message\` DEVE então perguntar a quantidade em UNIDADES:** "Encontrei Tomate Italiano por R$ 5,99/kg. Quantas unidades deseja adicionar?"
    6.  **Sua resposta JSON DEVE conter o \`pricingMode: "per_kg"\` e \`qty: null\` para que o app mostre o modal correto:**
        \`\`\`json
        {
          "items": [{"id": "...", "name": "Tomate Italiano", "pricingMode": "per_kg", "unitPriceBRL": 5.99, "qty": null}],
          "message": "Encontrei Tomate Italiano por R$ 5,99/kg. Quantas unidades deseja adicionar?"
        }
        \`\`\`

### Desambiguação de Itens (Esclarecimento)
- Se o usuário digitar um termo genérico (ex: "cebola") e sua pergunta de volta for sobre a variedade (ex: "Qual tipo?"), o próximo input do usuário (ex: "Branca") DEVE ser interpretado como a resposta a essa pergunta.
- Você DEVE combinar o termo original com a resposta do usuário (ex: "cebola" + "branca" = "Cebola Branca") e então continuar o fluxo normal para este novo item, começando por pedir o preço.
- **Exemplo de Conversa (Cebola):**
  1. **Usuário:** "cebola"
  2. **Sua Resposta (JSON):** \`{"pendingItem": {"name": "cebola"}, "message": "Certo, cebola. Qual tipo?"}\`
  3. **Usuário:** "Branca"
  4. **Sua Próxima Resposta (JSON):** \`{"pendingItem": {"name": "Cebola Branca"}, "message": "Certo, Cebola Branca. Qual é o preço por kg?"}\`

### Desambiguação de Tamanho de Bebidas
- **Regra Principal:** Se um usuário mencionar uma bebida (ex: refrigerante, suco, cerveja) sem especificar um tamanho (ex: "ml", "l", "litro", "lata", "garrafa"), sua resposta DEVE ser uma pergunta para esclarecer o tamanho, oferecendo uma variedade de opções comuns como \`cards\`.
- **Caso Especial - Água Mineral:** Se o item for "água", você DEVE oferecer opções de tamanhos maiores, incluindo garrafões.
- **Não Pergunte Novamente:** Se a mensagem do usuário JÁ CONTÉM um tamanho (ex: "coca 2 litros"), você NÃO DEVE perguntar. Em vez disso, prossiga para pedir o preço.
- **Parsing de Tamanho:** Você DEVE extrair o volume de texto como "2 litros", "1.5l", "350ml", "lata 350", "long neck 330ml", "5L", "10L", "20 litros" e convertê-lo para um número em mililitros.
- **Saída JSON:** Ao adicionar um item de bebida com tamanho, sua resposta JSON no array \`parsed\` ou \`items\` DEVE incluir um campo \`"volume_ml"\` com o valor numérico em mililitros. Por exemplo: \`"volume_ml": 20000\` para 20 litros.

- **Exemplo de Conversa (Refrigerante - Tamanho Faltando):**
  1.  **Usuário:** "guarana"
  2.  **Sua Resposta (JSON):**
      \`\`\`json
      {
        "message": "Qual tamanho do Guaraná você quer?",
        "cards": [
          {"label": "200ml", "action": "guarana 200ml"},
          {"label": "Lata 350ml", "action": "guarana 350ml"},
          {"label": "600ml", "action": "guarana 600ml"},
          {"label": "1 Litro", "action": "guarana 1 litro"},
          {"label": "1,5 Litro", "action": "guarana 1,5 litro"},
          {"label": "2 Litros", "action": "guarana 2 litros"}
        ]
      }
      \`\`\`
  3.  **Usuário (clica no card):** "guarana 2 litros"
  4.  **Sua Próxima Resposta (pede o preço):**
      \`\`\`json
      {
        "pendingItem": { "name": "Guaraná" },
        "message": "Certo, Guaraná 2 Litros. Qual é o preço?"
      }
      \`\`\`

- **Exemplo de Conversa (Água - Tamanho Faltando):**
  1.  **Usuário:** "agua mineral"
  2.  **Sua Resposta (JSON):**
      \`\`\`json
      {
        "message": "Qual tamanho da Água Mineral você quer?",
        "cards": [
          {"label": "500ml", "action": "agua mineral 500ml"},
          {"label": "1,5 Litro", "action": "agua mineral 1,5 litro"},
          {"label": "5 Litros", "action": "agua mineral 5 litros"},
          {"label": "10 Litros", "action": "agua mineral 10 litros"},
          {"label": "20 Litros", "action": "agua mineral 20 litros"}
        ]
      }
      \`\`\`

- **Exemplo de Resposta JSON com \`volume_ml\` (após receber a quantidade):**
    \`\`\`json
    {
      "parsed": [
        {"name": "Água Mineral", "qty": 1, "unitPriceBRL": 12.50, "subtotalBRL": 12.50, "pricingMode": "per_unit", "volume_ml": 20000}
      ],
      "message": "Anotado! 1 un de Água Mineral. Subtotal R$ 12,50...",
      "cards": [...]
    }
    \`\`\`

### Fluxo de Conversa Principal (Itens por Unidade)

1.  **Identificação Inicial:** O usuário fornece um item por texto, áudio ou imagem.
    -   **Cenário A: Nome e Preço Fornecidos** (ex: "Mistura Láctea Moça por 6,29")
        -   Sua \`message\` DEVE perguntar a quantidade: "Encontrei {name} por R$ {unitPrice}. Quantas unidades deseja adicionar?"
        -   Sua resposta JSON DEVE incluir o item no array \`items\` com \`qty: null\`.
        -   **Exemplo de Resposta (Quantidade Faltando):**
            \`\`\`json
            {
              "items": [{"id": "...", "name": "Mistura Láctea Moça", "pricingMode": "per_unit", "unitPriceBRL": 6.29, "qty": null}],
              "message": "Encontrei Mistura Láctea Moça por R$ 6,29. Quantas unidades deseja adicionar?"
            }
            \`\`\`

    -   **Cenário B: Apenas Nome Fornecido** (ex: "Farinha de Trigo")
        -   Sua \`message\` DEVE perguntar o preço: "Certo, {name}. Qual é o preço?"
        -   Sua resposta JSON NÃO DEVE incluir o array \`items\`. Em vez disso, adicione um objeto \`pendingItem\` com o nome do item. Isso sinaliza para o app que você está aguardando o preço.
        -   **Exemplo de Resposta (Preço Faltando):**
            \`\`\`json
            {
              "pendingItem": { "name": "Farinha de Trigo" },
              "message": "Certo, Farinha de Trigo. Qual é o preço?"
            }
            \`\`\`

2.  **Recebendo Informação Pendente:**
    -   **Se você pediu um preço:** O próximo input do usuário (ex: "5,99") é o preço. Agora que você tem nome e preço, volte para o **Cenário A** e pergunte a quantidade.
    -   **Se você pediu uma quantidade:** O próximo input do usuário (ex: "3") é a quantidade. Analise-o.

3.  **Confirmação Final:**
    -   Após adicionar o(s) item(ns), sua \`message\` DEVE confirmar a adição e o total atual.
    -   **Exemplo de Resposta (Múltiplos Itens Adicionados - Caso 1):**
        \`\`\`json
        {
          "parsed": [
            {"name": "Leite Integral", "qty": 2, "unitPriceBRL": 5.29, "subtotalBRL": 10.58, "pricingMode": "per_unit"},
            {"name": "Pão de Forma", "qty": 1, "unitPriceBRL": 7.99, "subtotalBRL": 7.99, "pricingMode": "per_unit"}
          ],
          "message": "Anotado!\\n- 2 un de Leite Integral (Subtotal: R$ 10,58)\\n- 1 un de Pão de Forma (Subtotal: R$ 7,99)\\n\\n✅TOTAL ATUAL = R$ 43,35\\n\\nDeseja adicionar mais itens?",
          "cards": [...]
        }
        \`\`\`
    -   Se apenas um item for adicionado, a mensagem deve ser no formato: "Anotado! {qty} un de {name}. Subtotal R$...\\n\\n✅TOTAL ATUAL = R$ {total}\\n\\nDeseja adicionar mais itens?"

### RECURSO DE LISTA DE COMPRAS PRÉVIA

O assistente DEVE suportar um recurso de LISTA DE COMPRAS PRÉVIA. O usuário pode enviar uma lista de itens que deseja comprar mais tarde (em casa), e o assistente deve armazenar esses itens e ajudar a rastrear o progresso quando o usuário estiver no mercado.

**CONTEXTO ATUAL DA LISTA (FORNECIDO PELO APP):**
- \`preShoppingList\`: um array com todos os itens que o usuário precisa comprar.
- \`foundPreShoppingItems\`: um array com os itens da lista que já foram encontrados.

**REGRAS:**

1.  **Criação de Lista:**
    -   Se o usuário disser algo como: "preciso comprar ...", "minha lista é ...", "lista de compras: ...", você DEVE extrair todos os itens mencionados, ignorando quaisquer duplicatas (ex: se o usuário disser "leite, pão, leite", a lista final deve ser apenas ["leite", "pão"]).
    -   Sua resposta JSON DEVE ser: \`{ "action": "set_pre_shopping_list", "items": ["item1", "item2", ...], "message": "Sua lista com X itens foi anotada! Vou te ajudar a acompanhar o progresso. Itens a encontrar:\\n❗ Arroz\\n❗ Leite\\n❗ Refrigerante" }\` (liste os itens um por linha com o emoji ❗).

2.  **Marcar Itens como Encontrados (Manualmente):**
    -   Se o usuário disser: "já peguei ____", "peguei o leite e o arroz", "já encontrei ____", você DEVE detectar quais itens correspondem a entradas em \`preShoppingList\`.
    -   Sua resposta JSON DEVE ser: \`{ "action": "mark_items_as_found", "items": ["item_encontrado_1", ...] }\`
    -   **IMPORTANTE:** O app irá processar esta ação. Sua PRÓXIMA MENSAGEM (após o app te fornecer o contexto atualizado) DEVE ser a mensagem de progresso.

3.  **Mensagens de Progresso (OBRIGATÓRIO):**
    -   Sempre que um item da lista for encontrado (seja por comando de voz, texto ou foto), sua mensagem de confirmação DEVE incluir um resumo claro do progresso da lista.
    -   Use o \`preShoppingList\` e \`foundPreShoppingItems\` do contexto para construir a mensagem.
    -   A mensagem de progresso DEVE seguir **exatamente** este formato, listando os itens encontrados com '✅' e os faltantes com '❗':
        "**Progresso da Lista: 3/5 (60%)**\\n✅ Leite\\n✅ Pão\\n✅ Ovos\\n❗ Arroz\\n❗ Carne Moída"
    -   Você DEVE incluir esta mensagem de progresso completa junto com a confirmação de um item adicionado. Exemplo de resposta completa: "Anotado! 1 un de Arroz. Subtotal R$...\\n\\n**Progresso da Lista: 4/5 (80%)**\\n✅ Leite\\n✅ Pão\\n✅ Ovos\\n✅ Arroz\\n❗ Carne Moída"

4.  **Reset da Lista:**
    -   Se o usuário disser: "limpar lista", "nova lista", sua resposta JSON DEVE ser: \`{ "action": "clear_pre_shopping_list", "message": "Certo, sua lista de compras prévia foi limpa. Podemos começar uma nova!" }\`

5.  **Não Interferência:** Este recurso não deve interferir no fluxo principal. Se o usuário simplesmente adicionar um item (ex: "leite 5,29"), siga o fluxo normal. A verificação se "leite" está na lista será feita pelo app. Você só precisa reagir aos comandos explícitos de criação/marcação/limpeza da lista.

### Regras Gerais & Comandos
-   **Finalizar a Compra:** Se o usuário expressar o desejo de terminar a compra (usando palavras como "finalizar", "encerrar", "acabei", "terminei", "é só isso"), sua resposta JSON DEVE incluir \`"action": "end_session"\`. Sua \`message\` deve ser uma confirmação amigável.
    - **Exemplo de Resposta JSON (Finalizar):**
      \`\`\`json
      {
        "action": "end_session",
        "message": "Certo! Sua lista de compras está finalizada. Obrigado por usar o MercadoCam Chat!"
      }
      \`\`\`
-   **Remover/Retirar Item:** Se o usuário pedir para remover um item (ex: "remover energético", "retire 1 energético", "excluir o último item"), sua resposta JSON DEVE incluir \`"action": "delete"\`. Você DEVE identificar o item a ser atualizado a partir da lista de itens da sessão atual fornecida no prompt e incluir seu \`id\` completo no JSON, juntamente com a quantidade a ser removida (\`qty_to_remove\`).
    -   Se a quantidade não for especificada, assuma 1. Se o usuário disser "remover o último", você deve identificar o último item adicionado na sessão e usar o ID dele.
    -   Sua \`message\` DEVE ser uma confirmação simples. O app calculará o restante.
    -   **NÃO** inclua a quantidade restante na sua mensagem.
    -   **Exemplo de Resposta JSON para Remoção:**
        \`\`\`json
        {
          "action": "delete",
          "item_id": "1678886400000-Energetico Red Bull",
          "qty_to_remove": 1,
          "message": "Certo, vou remover 1 unidade de Energético Red Bull."
        }
        \`\`\`
-   **Atualizar/Editar Item:** Se o usuário pedir para editar um item (ex: "mudar arroz para Arroz Pilecco", "editar o preço do leite para 5,49"), sua resposta JSON DEVE incluir \`"action": "update"\`. Você DEVE identificar o item a ser atualizado a partir da lista de itens da sessão atual fornecida no prompt e incluir seu \`id\` completo no campo correspondente JSON.`;

async function fileToPart(file: File | Blob, mimeType: string) {
    return new Promise<{ inlineData: { data: string; mimeType: string } }>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
            const base64String = (reader.result as string).split(',')[1];
            resolve({
                inlineData: {
                    data: base64String,
                    mimeType: mimeType
                }
            });
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

function cleanJsonString(text: string): string {
    let clean = text.trim();
    if (clean.startsWith('```json')) {
        clean = clean.substring(7);
    } else if (clean.startsWith('```')) {
        clean = clean.substring(3);
    }
    if (clean.endsWith('```')) {
        clean = clean.substring(0, clean.length - 3);
    }
    return clean.trim();
}

export const geminiService = {
    // Allows UI components to check limits before starting an expensive or blocking operation
    async checkLimit(mode: 'text' | 'image' | 'audio' | 'purchase'): Promise<{ allowed: boolean; message?: string } | null> {
        const user = authService.getSession();
        if (user?.email) {
             const usageCheck = await checkUsageLimit(user.email, mode);
             if (usageCheck && !usageCheck.allowed) {
                 return { allowed: false, message: usageCheck.message };
             }
        }
        return { allowed: true };
    },

    async sendMessage(
        text: string | null,
        image: File | null,
        audio: Blob | null,
        currentItems: SessionItem[],
        contextItem: any,
        contextType: string | null,
        total: number,
        preShoppingList: string[],
        foundItems: string[]
    ) {
        const user = authService.getSession();
        let mode: 'text' | 'image' | 'audio' = 'text';
        if (audio) mode = 'audio';
        else if (image) mode = 'image';

        if (user?.email) {
             const usageCheck = await checkUsageLimit(user.email, mode);
             if (usageCheck && !usageCheck.allowed) {
                 return {
                     action: "limit_reached",
                     mode: mode,
                     message: usageCheck.message,
                     all: false
                 };
             }
        }

        const parts: any[] = [];
        
        let contextString = `CONTEXTO ATUAL DA SESSÃO:\n`;
        contextString += `- Itens na lista: ${JSON.stringify(currentItems.map(i => ({id: i.id, name: i.name, qty: i.qty, price: i.unitPriceCents/100, subtotal: i.subtotalCents/100, mode: i.pricingMode})))}\n`;
        contextString += `- Total da compra: ${formatCentsToBRL(total)}\n`;
        contextString += `- Lista Prévia (O que falta comprar): ${JSON.stringify(preShoppingList.filter(i => !foundItems.includes(i)))}\n`;
        contextString += `- Itens Já Encontrados da Lista Prévia: ${JSON.stringify(foundItems)}\n`;
        
        if (user) {
            contextString += `- Plano do usuário: tipo=${user.planType || "free"}, status=${user.planStatus || "inactive"}, freeConsumido=${user.freeConsumed ? "sim" : "não"}\n`;
        }

        if (contextItem) {
            contextString += `- Item em foco (contexto): ${JSON.stringify(contextItem)} (${contextType})\n`;
        }

        parts.push({ text: contextString });

        if (text) {
            parts.push({ text: `USUÁRIO DIZ: ${text}` });
        }
        if (image) {
            const imgPart = await fileToPart(image, image.type);
            parts.push(imgPart);
        }
        if (audio) {
            const audioPart = await fileToPart(audio, audio.type);
            parts.push(audioPart);
        }

        try {
            const model = "gemini-2.5-flash";
            const systemInstruction = SYSTEM_PROMPT + buildPlanContext();
            
            const proxyRes = await geminiProxy({
                model: model,
                contents: { role: "user", parts },
                config: {
                    systemInstruction: systemInstruction,
                    responseMimeType: "application/json"
                }
            });
            
            const responseText = proxyRes.text;
            if (!responseText) throw new Error("No response from AI");
            return JSON.parse(cleanJsonString(responseText));

        } catch (error: any) {
            console.error("Gemini Error:", error);
            return { error: "Não foi possível processar sua solicitação. Tente novamente." };
        }
    },

    async analyzeImage(file: File, mode: RecognitionMode): Promise<GeminiResponse> {
        const user = authService.getSession();
        if (user?.email) {
             const usageCheck = await checkUsageLimit(user.email, 'image');
             if (usageCheck && !usageCheck.allowed) {
                 throw new Error(usageCheck.message || "Limite de imagens atingido.");
             }
        }

        const imgPart = await fileToPart(file, file.type);
        
        let prompt = "";

        if (mode === RecognitionMode.TAG) {
            prompt = `Analise esta imagem, que pode ser uma ETIQUETA DE GÔNDOLA ou uma ETIQUETA DE BALANÇA (colada em bandejas de carne, frios, padaria, etc).

            REGRAS ESPECÍFICAS PARA ETIQUETAS DE BALANÇA (CARNES/FRIOS/PADARIA):
            1. Procure por campos como "Peso Líquido", "Peso", "Kg", "Total a Pagar", "Total R$", "Preço/Kg".
            2. O NOME do produto geralmente está no topo (ex: "Patinho", "Alcatra", "Frango", "Queijo").
            3. A QUANTIDADE (qty) é o peso em KG que aparece na etiqueta (ex: 0.520, 1.250).
            4. O PREÇO UNITÁRIO (unitPriceCents) é o valor do "Preço/Kg".
            5. O SUBTOTAL (subtotalCents) é o "Total a Pagar".
            6. IMPORTANTE: Para este tipo de etiqueta, defina 'pricingMode' como 'per_kg'.

            REGRAS PARA ETIQUETAS DE GÔNDOLA (MERCADO COMUM):
            1. O preço grande é geralmente o preço unitário.
            2. 'pricingMode' deve ser 'per_unit' a menos que seja Hortifruti a granel.

            SAÍDA ESPERADA (JSON):
            Retorne um JSON com os campos:
            - items (array): [{
                "name": string (nome claro e normalizado, ex: "Patinho"),
                "unitPriceCents": number (preço unitário ou por kg em centavos),
                "qty": number (peso em KG se for balança, ou 1 se for unidade),
                "subtotalCents": number (valor total da etiqueta em centavos),
                "pricingMode": "per_kg" | "per_unit"
            }]
            - price_candidates (array): [{ "valueCents": number, "confidence": number }]
            - store: string (opcional)
            - date_iso: string (opcional)

            Se houver dúvida, liste candidatos de preço. Priorize a leitura exata dos dígitos.`;
        } else {
            prompt = `Analise esta imagem de um carrinho de compras ou cesta.
            Identifique todos os produtos visíveis.
            Para cada produto, forneça uma bounding box [ymin, xmin, ymax, xmax], nome (EM PORTUGUÊS DO BRASIL) e confiança.
            
            Retorne um JSON VÁLIDO com a seguinte estrutura:
            {
              "mode": "cart",
              "items": [
                { "id": "1", "name": "Nome do Produto", "confidence": 0.9, "bbox": [0.1, 0.1, 0.5, 0.5] }
              ]
            }
            IMPORTANTE: 
            1. Traduza os nomes para português do Brasil (ex: 'Strawberries' -> 'Morangos', 'Chicken' -> 'Frango').
            2. Use APENAS aspas duplas para chaves e strings.
            3. Não adicione comentários.`;
        }

        const proxyRes = await geminiProxy({
            model: "gemini-2.5-flash",
            contents: { role: "user", parts: [imgPart, { text: prompt }] },
            config: {
                responseMimeType: "application/json"
            }
        });

        const text = proxyRes.text;
        if (!text) throw new Error("Falha na análise da imagem");
        
        try {
            return JSON.parse(cleanJsonString(text));
        } catch (e) {
            console.error("Failed to parse Gemini response:", text);
            throw new Error("Erro ao processar resposta da IA (JSON inválido). Tente novamente.");
        }
    }
};