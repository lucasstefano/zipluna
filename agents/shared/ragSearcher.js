/**
 * agents/shared/ragSearcher.js
 *
 * Decide se precisa buscar RAG e executa a busca com o novo fluxo:
 *   1. Se decision planejou queries com intent → searchMultipleRAG (filtrado por intent)
 *   2. Se há signals genéricos → searchRAG simples com intent inferido
 *   3. Caso contrário → sem busca
 */

import { searchRAG as vectorSearch, searchMultipleRAG } from "../../adapters/rag/index.js";

// Mapeia signals para intents de fallback quando não há plano_rag
const SIGNAL_TO_INTENT = {
  PRODUCT_SIGNAL:               "PRODUCT_FEATURE",
  PRICE_SIGNAL:                 "PRICING",
  RESGATE_HAS_DOUBTS_SIGNAL:    "GENERAL",
  HAS_DOUBTS_SIGNAL:            "GENERAL",
};

/**
 * @param {object} decision    — output do decisionService.classify()
 * @param {string} userMessage — mensagem atual do usuário
 * @param {number} [limit=4]   — limite de resultados por query
 * @returns {Promise<string>}  — contexto RAG formatado (ou "" se nenhum)
 */
export async function search(decision, userMessage, limit = 4) {
  const plano = decision?.plano_rag || [];

  // 1. Plano explícito do decision com intent + query
  if (plano.length > 0) {
    return searchMultipleRAG(plano, Math.ceil(limit / plano.length));
  }

  // 2. Fallback por signals — inferindo intent a partir do signal ativo
  const signals = decision?.signals || {};

  for (const [signal, intent] of Object.entries(SIGNAL_TO_INTENT)) {
    if (signals[signal]) {
      const results = await vectorSearch(userMessage, limit, intent);
      return results.join("\n\n");
    }
  }

  return "";
}