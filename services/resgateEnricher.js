/**
 * services/resgateEnricher.js
 *
 * Detecta se o lead pertence a um fluxo de resgate ativo e enriquece com dados do RD.
 * Este service ORQUESTRA: lê índice (indexStore), busca deal (dealFetcher), marca handled.
 *
 * Origem: resgateEnricher.js (detectAndEnrichResgate)
 *
 * Dependências:
 *   adapters/firebase/indexStore.js      → getResgateIndex, markResgateIndexHandled
 *   adapters/rdstation/dealFetcher.js    → fetchDeal
 */

import * as indexStore from "../adapters/firebase/indexStore.js";
import { fetchDealWithHistory, fetchDeal } from "../adapters/rdstation/dealFetcher.js";
import { summarizeDealHistory } from "./dealHistorySummarizer.js";

const ALLOWED_ORIGINS = new Set(["whatsapp", "simulator", "multi-teste"]);

/**
 * @param {Object} opts
 * @param {string} opts.phone   — telefone normalizado do lead
 * @param {string} opts.origin  — origem da mensagem
 * @param {Object} opts.session — dados da sessão atual (para check de cache)
 * @returns {Promise<import('../core/types.js').ResgateEnrichResult>}
 */
export async function detectAndEnrich({ phone, origin, session }) {
  if (!ALLOWED_ORIGINS.has(origin) || !phone) {
    return { isResgate: false };
  }

  // Cache: sessão já enriquecida (não buscar de novo)
  if (session?.agent_mode === "RESGATE" && session?.resgate_enriched === true) {
    return {
      isResgate: true,
      dealId:    session.resgate_deal_id || null,
      tp:        session.resgate_tp      || null,
      fromCache: true,
      rdData:    null,
    };
  }

  // Busca no índice local (Firestore)
  const index = await indexStore.getResgateIndex(phone, origin);
  if (!index?.dealId) return { isResgate: false };

  console.log(`[resgateEnricher] Resgate detectado (${origin}) → dealId=${index.dealId} tp=${index.tp}`);

  // Busca dados completos do deal no RD Station + histórico em paralelo
  const [rdData, { dealMeta, activities }] = await Promise.all([
    fetchDeal(index.dealId),
    fetchDealWithHistory(index.dealId),
  ]);
  console.log(`[resgateEnricher] Dados do deal carregados, rdData)`,rdData);

  // Gerar resumo do histórico do deal (anotações, etapas, tarefas)
  let historico_resumo = "";
  try {
    historico_resumo = await summarizeDealHistory(activities, dealMeta);
    if (historico_resumo) {
      console.log(`[resgateEnricher] Resumo do histórico gerado (${historico_resumo.length} chars)`);
    }
  } catch (err) {
    console.warn("[resgateEnricher] Falha ao gerar resumo do histórico:", err?.message);
  } 
  console.log(`[resgateEnricher] Resumo do histórico: (${historico_resumo}`);

  // Marca índice como handled (evita race condition)
  await indexStore.markResgateIndexHandled(phone, origin);

  return {
    isResgate: true,
    dealId:    index.dealId,
    tp:        index.tp,
    nome:      index.nome || rdData?.nome_deal || rdData?.rd_contact_name || "",
    rdData,
    historico_resumo,
    data_entrada_resgate: index.createdAt || index.scheduledAt || index.created_at || dealMeta.created_at || null,
    fromCache: false,
  };
}

/**
 * Re-export para uso externo (ex: Executor WPP).
 */
export async function saveResgateIndex(phone, data, origin) {
  return indexStore.saveResgateIndex(phone, data, origin);
}